import { createClient } from 'jsr:@supabase/supabase-js@2';
import { isInternalCall, getVerifiedUserId } from '../_shared/auth.ts';
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-custom-auth'
};
Deno.serve(async (req)=>{
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: corsHeaders
    });
  }
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const customAuthKey = Deno.env.get('PODCAST_SCRIPT_AUTH_KEY');
  const jsonHeaders = {
    ...corsHeaders,
    'Content-Type': 'application/json'
  };
  // Authentication: internal call (shared secret) OR verified user JWT
  const internal = isInternalCall(req);
  let userId: string | null = null;
  if (!internal) {
    userId = await getVerifiedUserId(req);
    if (!userId) {
      return new Response(JSON.stringify({
        error: 'Unauthorized'
      }), {
        status: 401,
        headers: jsonHeaders
      });
    }
  }
  try {
    const supabase = createClient(supabaseUrl, supabaseServiceKey);
    const { podcastId, step = 'start', audioData } = await req.json();
    if (!podcastId) {
      throw new Error('podcastId is required');
    }
    // Only the 'start' step is sent by the app. 'script_complete' (sent by podcast-script)
    // and 'audio_complete' (accepts audioData from the request) are function-to-function only.
    if (!internal && step !== 'start') {
      return new Response(JSON.stringify({
        success: false,
        error: 'Forbidden'
      }), {
        status: 403,
        headers: jsonHeaders
      });
    }
    // Get current podcast state
    const { data: podcast, error: fetchError } = await supabase.from('podcasts').select('*').eq('id', podcastId).single();
    if (fetchError || !podcast) {
      throw new Error(`Failed to fetch podcast: ${fetchError?.message}`);
    }
    // A user JWT may only act on its own podcast
    if (!internal && podcast.user_id !== userId) {
      return new Response(JSON.stringify({
        success: false,
        error: 'Forbidden'
      }), {
        status: 403,
        headers: jsonHeaders
      });
    }
    // Route based on current step
    if (step === 'start') {
      // Check if job is ready for script generation
      if (podcast.status !== 'pending') {
        if (podcast.status === 'script_generating' || podcast.status === 'script_complete') {
          console.log(`Script already in progress or complete (${podcast.status}), checking for next step`);
          return new Response(JSON.stringify({
            success: true,
            status: podcast.status
          }), {
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json'
            }
          });
        } else {
          console.warn(`Cannot start - status is ${podcast.status}, expected 'pending'`);
          return new Response(JSON.stringify({
            success: false,
            error: `Podcast status is ${podcast.status}, cannot start processing`
          }), {
            status: 400,
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json'
            }
          });
        }
      }
      if (!podcast.outline_data) {
        await supabase.from('podcasts').update({
          status: 'failed_script',
          error_internal: 'No outline data found'
        }).eq('id', podcastId);
        throw new Error('No outline data found');
      }
      // Trigger script generation (function will claim the job)
      if (!customAuthKey) {
        throw new Error('PODCAST_SCRIPT_AUTH_KEY is not configured');
      }
      const scriptResponse = await fetch(`${supabaseUrl}/functions/v1/podcast-script`, {
        method: 'POST',
        headers: {
          'X-Custom-Auth': customAuthKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          ...podcast.outline_data,
          podcastId: podcastId
        })
      });
      if (scriptResponse.ok) {
        return new Response(JSON.stringify({
          success: true,
          status: 'script_generating'
        }), {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json'
          }
        });
      } else {
        const errorText = await scriptResponse.text();
        await supabase.from('podcasts').update({
          status: 'failed_script',
          error_internal: `Script call failed: ${errorText}`
        }).eq('id', podcastId);
        throw new Error('Script generation failed to start');
      }
    } else if (step === 'script_complete') {
      // Check if job is ready for audio generation
      if (podcast.status !== 'script_complete') {
        if (podcast.status === 'audio_generating' || podcast.status === 'complete') {
          console.log(`Audio already in progress or complete (${podcast.status})`);
          return new Response(JSON.stringify({
            success: true,
            status: podcast.status
          }), {
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json'
            }
          });
        } else {
          console.warn(`Cannot start audio - status is ${podcast.status}, expected 'script_complete'`);
          return new Response(JSON.stringify({
            success: false,
            error: `Podcast status is ${podcast.status}, cannot start audio generation`
          }), {
            status: 400,
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json'
            }
          });
        }
      }
      if (!podcast.script_data) {
        await supabase.from('podcasts').update({
          status: 'failed_audio',
          error_internal: 'No script data found after script generation'
        }).eq('id', podcastId);
        throw new Error('No script data found');
      }
      // Trigger audio generation (function will claim the job)
      if (!customAuthKey) {
        throw new Error('PODCAST_SCRIPT_AUTH_KEY is not configured');
      }
      const audioResponse = await fetch(`${supabaseUrl}/functions/v1/podcast-audio`, {
        method: 'POST',
        headers: {
          'X-Custom-Auth': customAuthKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          scriptLines: podcast.script_data.scriptLines,
          userId: podcast.user_id,
          speed: 1.0,
          podcastId: podcastId
        })
      });
      if (audioResponse.ok) {
        return new Response(JSON.stringify({
          success: true,
          status: 'audio_generating'
        }), {
          headers: {
            ...corsHeaders,
            'Content-Type': 'application/json'
          }
        });
      } else {
        const errorText = await audioResponse.text();
        await supabase.from('podcasts').update({
          status: 'failed_audio',
          error_internal: `Audio call failed: ${errorText}`
        }).eq('id', podcastId);
        throw new Error('Audio generation failed to start');
      }
    } else if (step === 'audio_complete') {
      // Completing audio generation - final step
      if (podcast.status !== 'audio_generating') {
        // Fallback check: if we have valid audio data, proceed anyway (handles race conditions)
        if (audioData && audioData.url && (podcast.status === 'pending' || podcast.status === 'script_generating')) {
          console.warn(`Status is ${podcast.status} but audio data exists - completing podcast anyway`);
        } else {
          return new Response(JSON.stringify({
            success: false,
            error: `Podcast status is ${podcast.status}, expected 'audio_generating'`
          }), {
            status: 400,
            headers: {
              ...corsHeaders,
              'Content-Type': 'application/json'
            }
          });
        }
      }
      if (!audioData) {
        await supabase.from('podcasts').update({
          status: 'failed_audio',
          error_internal: 'No audio data provided from audio function'
        }).eq('id', podcastId);
        throw new Error('No audio data provided');
      }
      // Update with final results
      const { error: updateError } = await supabase.from('podcasts').update({
        audio_url: audioData.url,
        duration_seconds: audioData.duration,
        status: 'complete'
      }).eq('id', podcastId);
      if (updateError) {
        console.error('Failed to update podcast completion status:', updateError);
        throw new Error('Failed to update podcast completion status');
      }

      // Note: podcasts_generated counter is incremented by podcast-audio function
      console.log('[PODCAST-COMPLETE] Podcast marked as complete');

      return new Response(JSON.stringify({
        success: true,
        status: 'complete',
        audio_url: audioData.url,
        duration_seconds: audioData.duration
      }), {
        headers: {
          ...corsHeaders,
          'Content-Type': 'application/json'
        }
      });
    }
    return new Response(JSON.stringify({
      success: false,
      error: `Unknown step: ${step}`
    }), {
      status: 400,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json'
      }
    });
  } catch (error) {
    console.error('Process podcast jobs error:', error);
    return new Response(JSON.stringify({
      success: false,
      error: 'An error occurred, please try again later'
    }), {
      status: 500,
      headers: {
        ...corsHeaders,
        'Content-Type': 'application/json'
      }
    });
  }
});
