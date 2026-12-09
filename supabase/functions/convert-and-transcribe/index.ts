// Deno + Supabase Edge Function (JavaScript)
// File: supabase/functions/convert-and-transcribe/index.js
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import { getVerifiedUserId } from "../_shared/auth.ts";
// ---------- Environment ----------
const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
const SUPABASE_BUCKET_DEST = Deno.env.get("SUPABASE_BUCKET_DEST") || "alma-uploads";
const CONVERTER_URL = Deno.env.get("CONVERTER_URL"); // e.g. https://replicate-converter-...run.app
const CONVERTER_TOKEN = Deno.env.get("REPLICATE_CONVERTER_WORKER_TOKEN") || Deno.env.get("WORKER_TOKEN"); // required only when conversion is needed
const REPLICATE_API_TOKEN = Deno.env.get("REPLICATE_API_TOKEN");
const REPLICATE_MODEL = Deno.env.get("REPLICATE_MODEL") || "vaibhavs10/incredibly-fast-whisper";
const WEBHOOK_URL = Deno.env.get("WEBHOOK_URL") || "";
// Basic env sanity (warn only; function will still attempt to run)
for (const k of [
  "SUPABASE_URL",
  "SUPABASE_SERVICE_ROLE_KEY",
  "SUPABASE_BUCKET_DEST",
  "CONVERTER_URL",
  "REPLICATE_API_TOKEN"
]){
  if (!Deno.env.get(k)) console.warn(`[env] Missing ${k}`);
}
const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
// ---------- Helpers ----------
const sleep = (ms)=>new Promise((r)=>setTimeout(r, ms));
const json = (obj, status = 200)=>new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json"
    }
  });
// Buckets the app uploads audio to. Only these may be read through this function.
const ALLOWED_BUCKETS = new Set([
  "alma-uploads",
  SUPABASE_BUCKET_DEST
]);
const ALLOWED_FORMATS = new Set([
  "flac",
  "wav",
  "mp3"
]);
// True when `path` is a plain object path inside the caller's own `<userId>/` folder.
function isOwnedPath(path, userId) {
  if (typeof path !== "string" || path.length === 0 || path.length > 1024) return false;
  if (!path.startsWith(`${userId}/`)) return false;
  // No backslashes, percent-encoding or control characters
  if (/[\\%\u0000-\u001f]/.test(path)) return false;
  const segments = path.split("/");
  return segments.every((seg)=>seg !== "" && seg !== "." && seg !== "..");
}
// ---------- Handler ----------
Deno.serve(async (req)=>{
  try {
    if (req.method !== "POST") return new Response("Only POST", {
      status: 405
    });
    // Authentication: verified user JWT only (this function is called by the app, not by other functions)
    const userId = await getVerifiedUserId(req);
    if (!userId) {
      return json({
        error: "Unauthorized"
      }, 401);
    }
    const url = new URL(req.url);
    const mode = (url.searchParams.get("mode") || "sync").toLowerCase(); // "sync" (poll) | "async"
    let body;
    try {
      body = await req.json();
    } catch  {
      return json({
        error: "Invalid JSON body"
      }, 400);
    }
    const { src, format = "wav", replicate } = body || {};
    if (!src?.bucket || !src?.path) {
      return json({
        error: "src.bucket and src.path required"
      }, 400);
    }
    // The source must be in an allowed bucket and inside the caller's own folder
    if (typeof src.bucket !== "string" || !ALLOWED_BUCKETS.has(src.bucket) || !isOwnedPath(src.path, userId)) {
      return json({
        error: "Forbidden"
      }, 403);
    }
    if (typeof format !== "string" || !ALLOWED_FORMATS.has(format)) {
      return json({
        error: "Unsupported format"
      }, 400);
    }
    // Check if input is already a supported Whisper format (MP3, M4A, OGG, FLAC, WebM, etc.)
    const supportedFormats = [
      "mp3",
      "m4a",
      "ogg",
      "flac",
      "webm",
      "wav",
      "aac"
    ];
    const inputPath = String(src.path).toLowerCase();
    const inputExtension = inputPath.split(".").pop() || "";
    const isAlreadySupported = supportedFormats.includes(inputExtension);
    let destBucket = null;
    let destPath = null;
    let audioUrl = "";
    // Skip conversion if the input is already a supported Whisper format
    if (isAlreadySupported) {
      console.log(`✅ [CONVERT] Skipping conversion: ${inputExtension.toUpperCase()} is natively supported by Whisper`);
      // Create a signed URL directly for the source file (no conversion, so no cleanup needed)
      const EXPIRES = 60 * 30; // 30 minutes for download + processing buffer
      const { data: signed, error: signErr } = await supabase.storage.from(src.bucket).createSignedUrl(src.path, EXPIRES);
      if (signErr || !signed?.signedUrl) {
        return json({
          step: "sign",
          error: "createSignedUrl failed",
          details: signErr?.message
        }, 500);
      }
      audioUrl = signed.signedUrl;
    // Don't set destBucket/destPath - there's no converted file to clean up
    } else {
      // Only convert if input format is NOT supported
      console.log(`🔄 [CONVERT] Converting ${inputExtension.toUpperCase()} to ${format.toUpperCase()}`);
      if (!CONVERTER_URL || !CONVERTER_TOKEN) {
        console.error("[CONVERT] CONVERTER_URL or converter worker token is not configured");
        return json({
          error: "Converter is not configured"
        }, 500);
      }
      // 1) Ask the converter to transcode (pointer-in, pointer-out)
      const convertResp = await fetch(`${CONVERTER_URL}/convert`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${CONVERTER_TOKEN}`
        },
        body: JSON.stringify({
          src: {
            bucket: src.bucket,
            path: src.path
          },
          format,
          dest: {
            bucket: SUPABASE_BUCKET_DEST,
            prefix: "transcoded"
          }
        })
      });
      let convertJson = {};
      try {
        convertJson = await convertResp.json();
      } catch  {
      // leave as {}
      }
      if (!convertResp.ok) {
        return json({
          step: "convert",
          httpStatus: convertResp.status,
          error: convertJson?.error ?? "convert failed",
          details: convertJson
        }, convertResp.status || 500);
      }
      destBucket = String(convertJson.bucket);
      destPath = String(convertJson.objectPath);
      // 2) Create a short-lived signed download URL for Replicate
      const EXPIRES = 60 * 30; // 30 minutes for download + processing buffer
      const { data: signed, error: signErr } = await supabase.storage.from(destBucket).createSignedUrl(destPath, EXPIRES);
      if (signErr || !signed?.signedUrl) {
        return json({
          step: "sign",
          error: "createSignedUrl failed",
          details: signErr?.message
        }, 500);
      }
      audioUrl = signed.signedUrl;
    }
    // 3) Kick off Replicate prediction
    if (!REPLICATE_API_TOKEN) {
      console.error("[REPLICATE] REPLICATE_API_TOKEN is not configured");
      return json({
        error: "Transcription is not configured"
      }, 500);
    }
    const minimalInput = {
      task: "transcribe",
      ...replicate?.input ?? {},
      audio: audioUrl
    };
    // version: pin to a known hash from the model page
    const version = Deno.env.get("REPLICATE_MODEL_VERSION") || "vaibhavs10/incredibly-fast-whisper:3ab86df6c8f54c11309d4d1f930ac292bad43ace52d10c80d87eb258b3c9f79c";
    const createResp = await fetch("https://api.replicate.com/v1/predictions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${REPLICATE_API_TOKEN}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        version,
        input: minimalInput,
        ...mode === "async" && WEBHOOK_URL ? {
          webhook: WEBHOOK_URL,
          webhook_events_filter: [
            "completed",
            "failed"
          ]
        } : {}
      })
    });
    const createdText = await createResp.text();
    let created;
    try {
      created = JSON.parse(createdText);
    } catch  {
      created = {
        raw: createdText
      };
    }
    if (!createResp.ok) {
      return json({
        step: "replicate_create",
        httpStatus: createResp.status,
        error: created?.error ?? created,
        inputPreview: {
          audio: audioUrl.slice(0, 120) + (audioUrl.length > 120 ? "…" : "")
        }
      }, createResp.status || 400);
    }
    const predictionId = created.id;
    if (mode === "async") {
      // Return immediately; webhook will receive the result later
      return json({
        ok: true,
        mode,
        convert: {
          bucket: destBucket,
          path: destPath
        },
        predictionId,
        status: created.status
      });
    }
    // 4) Poll Replicate until completion (<= ~140s)
    const deadline = Date.now() + 140_000; // 140s budget
    let status = created.status;
    let output = created.output ?? null;
    let error = created.error ?? null;
    const statusUrl = created?.urls?.get || `https://api.replicate.com/v1/predictions/${predictionId}`;
    while(Date.now() < deadline && (status === "starting" || status === "processing" || status === "queued")){
      await sleep(2000);
      const sResp = await fetch(statusUrl, {
        headers: {
          Authorization: `Token ${REPLICATE_API_TOKEN}`
        }
      });
      const sText = await sResp.text();
      let sJson;
      try {
        sJson = JSON.parse(sText);
      } catch  {
        sJson = {
          raw: sText
        };
      }
      status = sJson.status;
      output = sJson.output ?? output;
      error = sJson.error ?? error;
      if (status === "succeeded" || status === "failed" || status === "canceled") break;
    }
    return json({
      ok: true,
      mode,
      convert: {
        bucket: destBucket,
        path: destPath
      },
      predictionId,
      status,
      output,
      error
    });
  } catch (e) {
    return json({
      error: String(e)
    }, 500);
  }
});
