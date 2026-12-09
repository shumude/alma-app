import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { matchesSecret } from "../_shared/auth.ts";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const SUPABASE_BUCKET_TTS = Deno.env.get("SUPABASE_BUCKET_TTS") || "alma-uploads";
const TTS_CACHE_TTL_DAYS = Number(Deno.env.get("TTS_CACHE_TTL_DAYS") || "30");
const TTS_CACHE_CLEANUP_BATCH = Number(Deno.env.get("TTS_CACHE_CLEANUP_BATCH") || "200");
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "authorization, content-type, x-cron-secret",
  "Content-Type": "application/json"
};
const respond = (body, status = 200)=>new Response(JSON.stringify(body), {
    status,
    headers: corsHeaders
  });
const createSupabaseClient = ()=>{
  if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
    throw new Error("Supabase environment variables are not configured");
  }
  return createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
};
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders
    });
  }
  if (req.method !== "POST") {
    return respond({
      error: "Method not allowed"
    }, 405);
  }
  // Fails closed: rejected when TTS_CACHE_CRON_SECRET is unset or the header does not match
  if (!matchesSecret("TTS_CACHE_CRON_SECRET", req.headers.get("x-cron-secret"))) {
    return respond({
      error: "Unauthorized"
    }, 401);
  }
  if (TTS_CACHE_TTL_DAYS <= 0) {
    return respond({
      ok: false,
      message: "TTS cache cleanup disabled (TTL <= 0)"
    });
  }
  const supabase = createSupabaseClient();
  const cutoff = new Date(Date.now() - TTS_CACHE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
  try {
    const { data: staleSources, error: selectError } = await supabase.from("sources").select("id, user_id, tts_audio, last_opened_at").not("tts_audio", "is", null).or(`last_opened_at.is.null,last_opened_at.lt.${cutoff}`).order("last_opened_at", {
      ascending: true,
      nullsFirst: true
    }).limit(TTS_CACHE_CLEANUP_BATCH);
    if (selectError) {
      throw selectError;
    }
    if (!staleSources || staleSources.length === 0) {
      return respond({
        ok: true,
        deletedObjects: 0,
        clearedSources: 0,
        cutoff
      });
    }
    // tts_audio lives in a user-writable row: only accept our own cache file names, never a path
    const isCacheFileName = (name)=>typeof name === "string" && /^[a-f0-9]{64}\.(mp3|wav|opus|flac|pcm)$/.test(name);
    const storagePaths = staleSources.map((row)=>row.user_id && isCacheFileName(row.tts_audio) ? `${row.user_id}/tts/${row.tts_audio}` : null).filter((path)=>Boolean(path));
    const sourceIds = staleSources.map((row)=>row.id);
    let deletedCount = 0;
    if (storagePaths.length > 0) {
      const { data: deletionResult, error: deleteError } = await supabase.storage.from(SUPABASE_BUCKET_TTS).remove(storagePaths);
      if (deleteError) {
        console.warn("[cleanup-tts] Storage deletion error:", deleteError);
      } else {
        deletedCount = deletionResult?.length ?? storagePaths.length;
      }
    }
    const { error: updateError } = await supabase.from("sources").update({
      tts_audio: null
    }).in("id", sourceIds);
    if (updateError) {
      throw updateError;
    }
    return respond({
      ok: true,
      deletedObjects: deletedCount,
      clearedSources: sourceIds.length,
      cutoff
    });
  } catch (error) {
    console.error("[cleanup-tts] Cleanup failed:", error);
    return respond({
      error: "TTS cleanup failed",
      details: error instanceof Error ? error.message : String(error)
    }, 500);
  }
});
