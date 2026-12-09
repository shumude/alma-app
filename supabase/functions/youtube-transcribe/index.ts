// Deno + Supabase Edge Function
// File: supabase/functions/youtube-transcribe/index.ts
import { logCost } from '../_shared/cost-tracker.ts';
import { resolveCaller } from '../_shared/auth.ts';

const RAPIDAPI_KEY = Deno.env.get("RAPIDAPI_KEY");
const RAPIDAPI_HOST = "youtube-transcribe-fastest-youtube-transcriber.p.rapidapi.com";
// Basic env sanity
if (!RAPIDAPI_KEY) {
  console.warn("[env] Missing RAPIDAPI_KEY");
}
// ---------- Helpers ----------
const json = (obj, status = 200)=>new Response(JSON.stringify(obj, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json"
    }
  });
// ---------- Extract Video ID from URL ----------
function extractVideoId(url) {
  try {
    const urlObj = new URL(url);
    // Handle youtu.be format
    if (urlObj.hostname === 'youtu.be') {
      return urlObj.pathname.slice(1);
    }
    // Handle youtube.com format
    if (urlObj.hostname.includes('youtube.com')) {
      return urlObj.searchParams.get('v');
    }
    return null;
  } catch  {
    // If URL parsing fails, try regex as fallback
    const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\s]+)/);
    return match ? match[1] : null;
  }
}
// ---------- Handler ----------
Deno.serve(async (req)=>{
  try {
    if (req.method !== "POST") {
      return new Response("Only POST requests allowed", {
        status: 405
      });
    }
    let body;
    try {
      body = await req.json();
    } catch  {
      return json({
        error: "Invalid JSON body"
      }, 400);
    }
    const { youtubeUrl, videoId: providedVideoId, lang = "en", userId: bodyUserId } = body || {};
    // Acting user: verified JWT (body userId is only honored on trusted internal calls)
    const userId = await resolveCaller(req, bodyUserId);
    if (!userId) {
      return json({
        error: "User authentication required"
      }, 401);
    }
    if (!youtubeUrl && !providedVideoId) {
      return json({
        error: "Either 'youtubeUrl' or 'videoId' is required"
      }, 400);
    }
    // Extract or use provided video ID
    let videoId = providedVideoId;
    if (!videoId && youtubeUrl) {
      videoId = extractVideoId(youtubeUrl);
      if (!videoId) {
        return json({
          error: "Could not extract video ID from URL",
          providedUrl: youtubeUrl
        }, 400);
      }
    }
    console.log(`[YouTube Transcribe] Processing video: ${videoId}, language: ${lang}`);
    // Build RapidAPI request URL
    const encodedUrl = encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`);
    const apiUrl = `https://${RAPIDAPI_HOST}/transcript?url=${encodedUrl}&video_id=${encodeURIComponent(String(videoId))}&lang=${encodeURIComponent(String(lang))}`;
    // Make request to RapidAPI
    const response = await fetch(apiUrl, {
      method: "GET",
      headers: {
        "x-rapidapi-key": RAPIDAPI_KEY || "",
        "x-rapidapi-host": RAPIDAPI_HOST
      }
    });
    const responseText = await response.text();
    if (!response.ok) {
      console.error(`[YouTube Transcribe] API Error: ${response.status}`, responseText);
      return json({
        error: "Failed to fetch transcript from YouTube",
        status: response.status,
        details: responseText
      }, response.status || 500);
    }
    // Parse the response
    let result;
    try {
      result = JSON.parse(responseText);
    } catch  {
      // If parsing fails, return raw text
      console.error(`[YouTube Transcribe] Failed to parse response`);
      return json({
        error: "Failed to parse transcript response",
        raw: responseText
      }, 500);
    }
    // Check if API returned success
    if (result.status !== "success" || !result.data) {
      console.error(`[YouTube Transcribe] API returned non-success status:`, result);
      return json({
        error: "Transcript API returned error",
        details: result
      }, 500);
    }
    console.log(`[YouTube Transcribe] Success for video: ${videoId}`);

    // Check if user has minimum credits before processing
    if (userId) {
      const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2.39.3');
      const supabaseUrl = Deno.env.get('SUPABASE_URL');
      const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if (supabaseUrl && supabaseKey) {
        const supabase = createClient(supabaseUrl, supabaseKey);
        const { data: creditCheck, error: creditCheckError } = await supabase
          .rpc('check_min_credits', { p_user_id: userId, p_minimum: 10 });

        if (creditCheckError) {
          console.error('[YOUTUBE] Credit check failed:', creditCheckError);
          return json({ error: 'Failed to check credit balance' }, 500);
        }

        if (!creditCheck.has_credits) {
          return json({
            error: 'insufficient_credits',
            message: 'You need at least 10 credits to transcribe videos. Watch an ad to earn more credits.',
            balance: creditCheck.balance
          }, 402);
        }
      }
    }

    // Log event with cost=$0 for request counting only (RapidAPI is not AI model)
    if (userId) {
      try {
        await logCost({
          userId,
          eventType: 'youtube_transcribe',
          sourceType: 'youtube',
          provider: 'rapidapi',
          model: 'youtube-transcriber',
          costDollars: 0, // RapidAPI is not an AI model, log for counting only
          tokenUsage: undefined,
          metadata: {
            video_id: videoId,
            language: result.data.lang || lang,
            transcript_length: result.data.text?.length || 0
          }
        });
        console.log('[YOUTUBE] Request logged successfully');
      } catch (error) {
        console.error('[YOUTUBE] Failed to log request:', error);
      }

      // Deduct credits from user balance (cost is $0 for RapidAPI, so this won't execute)
      // Framework is in place for future if costs are added
      const cost = 0;
      if (userId && cost > 0) {
        const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2.39.3');
        const supabaseUrl = Deno.env.get('SUPABASE_URL');
        const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        if (supabaseUrl && supabaseKey) {
          const supabase = createClient(supabaseUrl, supabaseKey);
          const { data: deductResult, error: deductError } = await supabase.rpc(
            'deduct_credits_internal',
            {
              p_user_id: userId,
              p_cost_dollars: cost,
              p_action_type: 'youtube'
            }
          );

          if (deductError) {
            console.error('[YOUTUBE] Failed to deduct credits:', deductError);
          } else if (deductResult?.success) {
            console.log('[YOUTUBE] Credits deducted successfully, new balance:', deductResult.new_balance);
          }
        }
      }
    }

    // Return the transcript data with clean structure
    return json({
      success: true,
      videoId,
      lang: result.data.lang || lang,
      text: result.data.text,
      chunks: result.data.chunks,
      availableLangs: result.data.available_langs
    });
  } catch (e) {
    console.error("[YouTube Transcribe] Error:", e);
    return json({
      error: String(e)
    }, 500);
  }
});
