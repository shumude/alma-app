import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { logCost } from '../_shared/cost-tracker.ts';
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SUPABASE_BUCKET_TTS = Deno.env.get("SUPABASE_BUCKET_TTS") || "alma-uploads";
const textEncoder = new TextEncoder();
// CORS helper
const cors = (body, status = 200)=>new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, content-type"
    }
  });
// Safe JSON reader
async function safeReadJson(res) {
  const txt = await res.text();
  try {
    return JSON.parse(txt);
  } catch  {
    return {
      raw: txt
    };
  }
}
const arrayBufferToBase64 = (buffer)=>{
  let binary = "";
  const bytes = new Uint8Array(buffer);
  const len = bytes.byteLength;
  for(let i = 0; i < len; i++){
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
};
const base64ToUint8Array = (base64)=>{
  const normalized = base64.replace(/[^A-Za-z0-9+/=]/g, "");
  const binary = atob(normalized);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for(let i = 0; i < len; i++){
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
};
const bufferToHex = (buffer)=>{
  return Array.from(new Uint8Array(buffer)).map((b)=>b.toString(16).padStart(2, "0")).join("");
};
const formatContentType = (format)=>{
  switch(format){
    case "mp3":
      return "audio/mpeg";
    case "wav":
      return "audio/wav";
    case "opus":
      return "audio/ogg";
    case "flac":
      return "audio/flac";
    case "pcm":
      return "audio/wave";
    default:
      return "audio/mpeg";
  }
};
const ensureAuthClient = ()=>{
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase environment not configured");
  }
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
};
// Main handler
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") return cors("{}");
  try {
    const authHeader = req.headers.get("authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return cors(JSON.stringify({
        error: "Unauthorized"
      }), 401);
    }
    const supabase = ensureAuthClient();
    const token = authHeader.substring(7);
    const { data: { user }, error: userError } = await supabase.auth.getUser(token);
    if (userError || !user) {
      return cors(JSON.stringify({
        error: "Unauthorized"
      }), 401);
    }
    const body = await req.json();
    const { text, voice = "af_heart", speed = 1.0, output_format = "mp3", source_id } = body;
    if (!text || typeof text !== "string" || text.trim().length === 0) {
      return cors(JSON.stringify({
        error: "Text is required and must be a non-empty string"
      }), 400);
    }

    // Check if user has minimum credits before processing
    const { data: creditCheck, error: creditCheckError } = await supabase
      .rpc('check_min_credits', { p_user_id: user.id, p_minimum: 10 });

    if (creditCheckError) {
      console.error('[KOKORO-TTS] Credit check failed:', creditCheckError);
      return cors(JSON.stringify({ error: 'Failed to check credit balance' }), 500);
    }

    if (!creditCheck.has_credits) {
      return cors(JSON.stringify({
        error: 'insufficient_credits',
        message: 'You need at least 10 credits to generate audio. Watch an ad to earn more credits.',
        balance: creditCheck.balance
      }), 402);
    }
    // Resolve and validate voice selection (string or array)
    const ALLOWED_VOICES = new Set([
      "am_puck",
      "af_heart",
      "am_michael"
    ]);
    const presetVoices = Array.isArray(body.voices) ? body.voices : [
      voice
    ];
    if (!presetVoices.every((v)=>ALLOWED_VOICES.has(v))) {
      return cors(JSON.stringify({
        error: "Invalid voice selection"
      }), 400);
    }
    // Validate speed range
    const validSpeed = Math.max(0.5, Math.min(2.0, Number(speed) || 1.0));
    // Validate output format
    const validFormats = [
      "mp3",
      "wav",
      "opus",
      "flac",
      "pcm"
    ];
    const validFormat = validFormats.includes(output_format) ? output_format : "mp3";
    const trimmedText = text.trim();
    // Compute deterministic hash for caching (text + voices + speed + format)
    const digest = await crypto.subtle.digest("SHA-256", textEncoder.encode(`${trimmedText}|v=${presetVoices.join("+")}|s=${validSpeed}|f=${validFormat}`));
    const contentHash = bufferToHex(digest);
    const fileName = `${contentHash}.${validFormat}`;
    const objectPath = `${user.id}/tts/${fileName}`;
    console.log("[kokoro-tts] Request", {
      userId: user.id,
      textLength: trimmedText.length,
      voices: presetVoices,
      speed: validSpeed,
      format: validFormat,
      hash: contentHash
    });
    let audioBase64 = null;
    let fromCache = false;
    let formatUsed = validFormat;
    // Attempt to reuse cached audio
    try {
      const { data: existingData, error: downloadError } = await supabase.storage.from(SUPABASE_BUCKET_TTS).download(objectPath);
      if (!downloadError && existingData) {
        let arrayBuffer;
        if (typeof existingData.arrayBuffer === "function") {
          arrayBuffer = await existingData.arrayBuffer();
        } else if (existingData instanceof ArrayBuffer) {
          arrayBuffer = existingData;
        } else if ("data" in existingData && existingData.data instanceof ArrayBuffer) {
          arrayBuffer = existingData.data;
        } else {
          throw new Error("Unsupported cached data type");
        }
        audioBase64 = arrayBufferToBase64(arrayBuffer);
        fromCache = true;
        console.log("[kokoro-tts] Cache hit, reusing existing audio");
      }
    } catch (cacheError) {
      console.warn("[kokoro-tts] Cache lookup failed, will synthesize", cacheError);
    }
    let existingSourceAudio = null;
    if (source_id) {
      const { data: sourceRow, error: sourceError } = await supabase.from("sources").select("id, user_id, tts_audio").eq("id", source_id).maybeSingle();
      if (sourceError) {
        console.warn("[kokoro-tts] Failed to fetch source row", sourceError);
      } else if (sourceRow) {
        if (sourceRow.user_id !== user.id) {
          return cors(JSON.stringify({
            error: "Unauthorized source access"
          }), 403);
        }
        existingSourceAudio = sourceRow.tts_audio ?? null;
      }
    }
    let deepInfraCost = 0;
    if (!audioBase64) {
      console.log("[kokoro-tts] Cache miss, calling DeepInfra");
      const response = await fetch("https://api.deepinfra.com/v1/inference/hexgrad/Kokoro-82M", {
        method: "POST",
        headers: {
          "Authorization": `bearer ${Deno.env.get("DEEPINFRA_API_TOKEN")}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          text: trimmedText,
          preset_voice: presetVoices,
          speed: validSpeed,
          output_format: validFormat,
          return_timestamps: false
        })
      });
      const result = await safeReadJson(response);
      console.log("DeepInfra response status:", response.status);
      console.log("DeepInfra response keys:", Object.keys(result));
      if (!response.ok) {
        console.error("DeepInfra API error:", result);
        return cors(JSON.stringify({
          error: result.error || result.raw || "Failed to synthesize speech"
        }), response.status || 500);
      }
      if (!result.audio) {
        console.error("No audio data in DeepInfra response:", result);
        return cors(JSON.stringify({
          error: "No audio data received from TTS service"
        }), 500);
      }
      const audioMatch = String(result.audio).match(/^data:audio\/[a-z0-9+.-]+;base64,(.+)$/i);
      const base64Payload = audioMatch ? audioMatch[1] : String(result.audio);
      audioBase64 = base64Payload;
      deepInfraCost = result.inference_status?.cost || 0;
      formatUsed = result.output_format || validFormat;
      const bytes = base64ToUint8Array(base64Payload);
      const { error: uploadError } = await supabase.storage.from(SUPABASE_BUCKET_TTS).upload(objectPath, bytes, {
        contentType: formatContentType(formatUsed),
        upsert: true
      });
      if (uploadError) {
        console.error("[kokoro-tts] Failed to upload synthesized audio", uploadError);
        return cors(JSON.stringify({
          error: "Failed to upload synthesized audio"
        }), 500);
      }
      console.log("[kokoro-tts] Uploaded synthesized audio to cache", {
        bucket: SUPABASE_BUCKET_TTS,
        path: objectPath
      });

      // Log cost to database (only for non-cached TTS generation)
      if (deepInfraCost > 0) {
        try {
          await logCost({
            userId: user.id,
            eventType: 'tts_generation',
            sourceType: source_id ? 'text' : 'standalone',
            provider: 'deepinfra',
            model: 'hexgrad/Kokoro-82M',
            costDollars: deepInfraCost,
            tokenUsage: undefined,
            metadata: {
              source_id: source_id || null,
              text_length: trimmedText.length,
              voices: presetVoices,
              speed: validSpeed,
              format: formatUsed
            }
          });
          console.log('[KOKORO-TTS] Cost logged successfully');
        } catch (error) {
          console.error('[KOKORO-TTS] Failed to log cost:', error);
        }

        // Deduct credits from user balance
        if (deepInfraCost > 0) {
          const { data: deductResult, error: deductError } = await supabase.rpc(
            'deduct_credits_internal',
            {
              p_user_id: user.id,
              p_cost_dollars: deepInfraCost,
              p_action_type: 'kokoro_tts'
            }
          );

          if (deductError) {
            console.error('[KOKORO-TTS] Failed to deduct credits:', deductError);
          } else if (deductResult?.success) {
            console.log('[KOKORO-TTS] Credits deducted successfully, new balance:', deductResult.new_balance);
          }
        }
      }
    }
    // Update source record & clean up stale audio if needed
    if (source_id) {
      if (existingSourceAudio !== fileName) {
        const { error: updateError } = await supabase.from("sources").update({
          tts_audio: fileName
        }).eq("id", source_id).eq("user_id", user.id);
        if (updateError) {
          console.warn("[kokoro-tts] Failed to update source.tts_audio", updateError);
        } else {
          console.log("[kokoro-tts] Updated source.tts_audio", {
            sourceId: source_id,
            tts_audio: fileName
          });
        }
        // Only delete files that look like our own cache names (never a path from the DB row as-is)
        if (existingSourceAudio && existingSourceAudio !== fileName && /^[a-f0-9]{64}\.(mp3|wav|opus|flac|pcm)$/.test(existingSourceAudio)) {
          const oldPath = `${user.id}/tts/${existingSourceAudio}`;
          const { error: deleteError } = await supabase.storage.from(SUPABASE_BUCKET_TTS).remove([
            oldPath
          ]);
          if (deleteError) {
            console.warn("[kokoro-tts] Failed to delete old TTS audio", deleteError);
          } else {
            console.log("[kokoro-tts] Deleted old TTS audio", {
              oldPath
            });
          }
        }
      }
    }
    const mimeSubtype = formatUsed === "mp3" ? "mp3" : formatUsed;
    const responseData = {
      audio: `data:audio/${mimeSubtype};base64,${audioBase64}`,
      format: formatUsed,
      input_length: trimmedText.length,
      cost: deepInfraCost,
      voices: presetVoices,
      voice: presetVoices[0],
      speed: validSpeed,
      hash: contentHash,
      cached: fromCache
    };
    console.log("[kokoro-tts] Returning audio response", {
      format: responseData.format,
      input_length: responseData.input_length,
      cost: responseData.cost,
      cached: fromCache
    });
    return cors(JSON.stringify(responseData));
  } catch (error) {
    console.error("Kokoro TTS error:", error);
    return cors(JSON.stringify({
      error: `TTS synthesis failed: ${String(error)}`
    }), 500);
  }
});
