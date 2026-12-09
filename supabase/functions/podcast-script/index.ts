import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { logCost, extractOpenRouterCost } from '../_shared/cost-tracker.ts';
import { isInternalCall, resolveCaller } from '../_shared/auth.ts';
const MODEL = Deno.env.get("OPENROUTER_MODEL") ?? "openai/gpt-5-nano";
const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-custom-auth',
  'Content-Type': 'application/json'
};
// --- Helpers ---
function formatImageContent(images = []) {
  if (!Array.isArray(images) || images.length === 0) return [];
  return images.map((img)=>({
      type: "image_url",
      image_url: {
        url: `data:${img.mimeType};base64,${img.base64}`
      }
    }));
}
function makeUnifiedSystem(speakingStyle = 'neutral', wordCountRange, durationMinutes) {
  const styleGuidance = {
    neutral: "Use a balanced, conversational tone. Keep explanations clear and accessible while maintaining natural dialogue flow.",
    teacher: "Adopt an educational approach. Expert should provide detailed explanations with examples. Host should ask clarifying questions that help break down complex concepts for learning.",
    storyteller: "Use an engaging, narrative-driven style. Frame concepts as stories when possible. Include vivid examples and create a compelling listening experience with natural dramatic flow."
  };
  const currentStyle = styleGuidance[speakingStyle] || styleGuidance.neutral;
  return `You are writing a multi-segment, conversational 2-person podcast script.

SPEAKERS:
- Host (Alex): Friendly, curious, asks questions, guides conversation
- Expert (Sophia): Knowledgeable, provides explanations, shares insights

SPEAKING STYLE: ${speakingStyle.toUpperCase()}
${currentStyle}

CONVERSATION ELEMENTS:
- Include natural conversation elements like "That's interesting...", "What do you mean by...", "So if I understand correctly..."
- End the podcast with a outro with quick takeaways.

SEGMENT RULES:
- Segment 0 (first segment): Start with a SINGLE warm greeting by the host.
- Segments 1+ (later segments): No greetings like "Welcome" or "Welcome back". Start with a short transition.

WORD COUNT TARGET:
- Generate natural dialogue totaling ${wordCountRange || 'appropriate'} words which is ${durationMinutes || 'target'} minutes of speech at 140 WPM.

SEGMENT-SPECIFIC INSTRUCTIONS:
- Each segment may have individual "guidance" - follow these specific instructions for that segment
- Each segment has a "detailLevel" with full description - use this specific guidance for coverage depth
- Each segment has a "speakerStyle" with full description - use this to determine the conversational pattern
- If guidance is provided for a segment, prioritize those instructions while maintaining the specified detail level and speaker style

CONSTRAINTS:
- DO NOT include speaker labels in dialogue text (no "Host:", "Expert:", "Alex:", "Sophia:")
- Respect per-segment speakerStyle when writing dialogue for that segment
- Use natural dialogue with genuine host questions and informative expert answers
- Output a single flat array of lines; include segmentIndex on every line
- Generate sufficient content to reach the target word count across all segments
- Include a catchy podcast title (2-6 words)

OUTPUT FORMAT:
Return ONLY JSON matching the provided schema (no markdown, no commentary).`;
}
// --- Main handler ---
Deno.serve(async (req)=>{
  if (req.method === 'OPTIONS') {
    return new Response('ok', {
      headers: corsHeaders
    });
  }
  // Authentication: internal call (shared secret) OR verified user JWT
  const internal = isInternalCall(req);
  const jwtUserId = internal ? null : await resolveCaller(req);
  if (!internal && !jwtUserId) {
    return new Response(JSON.stringify({
      error: 'Unauthorized'
    }), {
      status: 401,
      headers: corsHeaders
    });
  }
  // Only set once the caller is known to be allowed to touch the podcast row
  // (used by the error handler below so it never marks someone else's podcast failed)
  let podcastAccessVerified = internal;
  try {
    const { outlineId, sourceId, segments, sourceContent, speakingStyle, globalGuidance, durationMinutes, podcastId, images = [], userId: bodyUserId } = await req.json();
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
    const supabase = createClient(supabaseUrl, supabaseKey);
    const hasImages = Array.isArray(images) && images.length > 0;
    if (hasImages) {
      console.log(`Podcast script: including ${images.length} image(s)`);
    }

    // Resolve the acting user. A body userId is only honoured on internal calls.
    const callerId = internal ? await resolveCaller(req, bodyUserId) : jwtUserId;
    let userId: string | null = callerId;
    if (podcastId) {
      const { data: podcast } = await supabase.from('podcasts').select('user_id').eq('id', podcastId).single();
      if (internal) {
        // Internal calls act for the podcast owner
        userId = podcast?.user_id || callerId;
      } else if (!podcast || podcast.user_id !== callerId) {
        // A user JWT may only act on its own podcast
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403,
          headers: corsHeaders
        });
      } else {
        podcastAccessVerified = true;
      }
    }
    if (!userId) {
      return new Response(JSON.stringify({ error: 'User authentication required' }), {
        status: 401,
        headers: corsHeaders
      });
    }

    // Get user's tier
    const { data: usageData } = await supabase
      .from('user_usage_tracking')
      .select('tier')
      .eq('user_id', userId)
      .order('period_start', { ascending: false })
      .limit(1)
      .maybeSingle();
    const userTier: string = usageData?.tier || 'free';

    // Enforce tier restrictions: free users can only use ~5 min podcasts (not 15 or 30 min)
    if (userTier === 'free' && durationMinutes && durationMinutes > 5) {
      console.log('[PODCAST-SCRIPT] Free user attempted to create podcast longer than 5 minutes');
      return new Response(JSON.stringify({
        error: 'tier_restriction',
        message: 'Standard and Deep podcast lengths are only available for Plus users. Please upgrade or use Quick length (~5 min).'
      }), {
        status: 403,
        headers: corsHeaders
      });
    }

    // Check if user has minimum credits before processing
    const { data: creditCheck, error: creditCheckError } = await supabase
      .rpc('check_min_credits', { p_user_id: userId, p_minimum: 10 });

    if (creditCheckError) {
      console.error('[PODCAST-SCRIPT] Credit check failed:', creditCheckError);
      return new Response(JSON.stringify({ error: 'Failed to check credit balance' }), {
        status: 500,
        headers: corsHeaders
      });
    }

    if (!creditCheck.has_credits) {
      return new Response(JSON.stringify({
        error: 'insufficient_credits',
        message: 'You need at least 10 credits to generate a podcast script. Watch an ad to earn more credits.',
        balance: creditCheck.balance
      }), {
        status: 402,
        headers: corsHeaders
      });
    }

    // CLAIM JOB FIRST - before any expensive operations
    if (podcastId) {
      const { data: claimedJob, error: claimError } = await supabase.from('podcasts').update({
        status: 'script_generating',
        started_at: new Date().toISOString()
      }).eq('id', podcastId).eq('status', 'pending').select().single();
      if (claimError || !claimedJob) {
        console.log('Job already claimed or invalid status, exiting');
        return new Response(JSON.stringify({
          error: 'Job already being processed'
        }), {
          status: 409,
          headers: corsHeaders
        });
      }
      console.log('Successfully claimed script generation job');
    }
    if (!segments || !Array.isArray(segments) || segments.length === 0) {
      throw new Error('No outline segments available for script generation');
    }
    // For photo sources, content can be empty (images are provided instead)
    if (!hasImages && (!sourceContent || typeof sourceContent !== 'string')) {
      throw new Error('No source content available for script generation');
    }
    // Calculate word count and minItems based on duration
    const targetDuration = durationMinutes || 15; // Default to 15 minutes
    // Word count ranges for different durations
    const wordCountRanges = {
      5: "500 - 1000",
      15: "1800 - 2400",
      30: "3600 - 4800. DO NOT EXCEED 5500 WORDS."
    };
    const wordCountRange = wordCountRanges[targetDuration] || `${Math.round(targetDuration * 120)} - ${Math.round(targetDuration * 160)}`;
    // Dynamic minItems based on duration to ensure adequate content
    const getMinItems = (duration)=>{
      switch(duration){
        case 5:
          return 8; // ~85 words per line average
        case 15:
          return 20; // ~105 words per line average
        case 30:
          return 30; // ~120 words per line average
        default:
          return Math.ceil(duration * 1.3); // fallback
      }
    };
    const minItems = getMinItems(targetDuration);
    console.log(`Generating 2-person podcast script: ${segments.length} segments, ${targetDuration}min target, ${wordCountRange} words, ${minItems}+ lines`);
    // Build a compact outline for the model
    const preparedSegments = segments.map((s, idx)=>({
        index: idx,
        label: s.label,
        summary: s.summary,
        speakerStyle: s.speakerStyle,
        suggestedPaths: Array.isArray(s.suggestedPaths) ? s.suggestedPaths : [],
        estMinutes: Math.round(s.estSeconds / 60 * 10) / 10,
        detailLevel: s.detailLevel || 'standard',
        guidance: s.guidance || ''
      }));
    const sourceExcerpt = sourceContent;
    const systemPrompt = makeUnifiedSystem(speakingStyle, wordCountRange, targetDuration);
    const userPromptText = [
      `Write a full multi-segment script using the following OUTLINE and SOURCE:`,
      '',
      `TARGET: Generate a ${targetDuration}-minute podcast script for Kokoro TTS (140 WPM)`,
      `WORD COUNT: Aim for ${wordCountRange} total words across all dialogue lines`,
      '',
      'OUTLINE (JSON):',
      JSON.stringify(preparedSegments, null, 2),
      '',
      'SOURCE:',
      sourceExcerpt,
      ...globalGuidance ? [
        '',
        'ADDITIONAL INSTRUCTIONS:',
        globalGuidance
      ] : [],
      ''
    ].join('\n');
    const userMessageContent = hasImages ? [
      {
        type: 'text',
        text: userPromptText
      },
      ...formatImageContent(images)
    ] : userPromptText;
    // --- OpenRouter Chat Completions call ---
    const scriptSchema = {
      type: 'object',
      properties: {
        title: {
          type: 'string',
          minLength: 3,
          maxLength: 50
        },
        lines: {
          type: 'array',
          minItems: minItems,
          items: {
            type: 'object',
            properties: {
              speaker: {
                type: 'string',
                enum: [
                  'host',
                  'expert'
                ]
              },
              text: {
                type: 'string'
              },
              segmentIndex: {
                type: 'integer',
                minimum: 0,
                maximum: Math.max(0, segments.length - 1)
              }
            },
            required: [
              'speaker',
              'text',
              'segmentIndex'
            ],
            additionalProperties: false
          }
        }
      },
      required: [
        'title',
        'lines'
      ],
      additionalProperties: false
    };
    const openAiResponse = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${Deno.env.get('OPENROUTER_API_KEY')}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        model: MODEL,
        messages: [
          {
            role: 'system',
            content: systemPrompt
          },
          {
            role: 'user',
            content: userMessageContent
          }
        ],
        max_tokens: 8000,
        usage: { include: true }, // Enable cost tracking
        response_format: {
          type: 'json_schema',
          json_schema: {
            name: 'podcast_script_minutes',
            schema: scriptSchema,
            strict: true
          }
        },
        provider: {
          order: [
            'openai'
          ],
          allow_fallbacks: false,
          require_parameters: true
        },
        reasoning: {
          effort: 'low'
        }
      })
    });
    if (!openAiResponse.ok) {
      const errorText = await openAiResponse.text();
      console.error('OpenRouter API Error:', errorText);
      throw new Error(`OpenRouter API failed: ${openAiResponse.status}`);
    }
    const aiResult = await openAiResponse.json();

    // Extract cost from OpenRouter response
    const { cost, tokenUsage } = extractOpenRouterCost(aiResult);

    // Log cost to database
    if (userId && cost > 0) {
      await logCost({
        userId,
        eventType: 'podcast_script',
        sourceType: hasImages ? 'photo' : 'text',
        provider: 'openrouter',
        model: MODEL,
        costDollars: cost,
        tokenUsage,
        metadata: {
          podcast_id: podcastId,
          source_id: sourceId,
          duration_minutes: durationMinutes,
          images_count: hasImages ? images.length : 0
        }
      });
    }

    // Deduct credits from user balance
    if (userId && cost > 0) {
      const { data: deductResult, error: deductError } = await supabase.rpc(
        'deduct_credits_internal',
        {
          p_user_id: userId,
          p_cost_dollars: cost,
          p_action_type: 'podcast_script'
        }
      );

      if (deductError) {
        console.error('[PODCAST-SCRIPT] Failed to deduct credits:', deductError);
        return new Response(JSON.stringify({ error: 'Failed to process credit deduction' }), {
          status: 500,
          headers: corsHeaders
        });
      }

      if (!deductResult?.success) {
        return new Response(JSON.stringify({
          error: 'credit_deduction_failed',
          message: 'Failed to deduct credits'
        }), {
          status: 500,
          headers: corsHeaders
        });
      }

      console.log('[PODCAST-SCRIPT] Credits deducted successfully, new balance:', deductResult.new_balance);
    }

    let parsed;
    try {
      const content = aiResult?.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error("No content in response");
      }
      parsed = typeof content === "string" ? JSON.parse(content) : content;
    } catch (e) {
      console.error('Failed to parse script response:', e);
      throw new Error('Invalid script format from model');
    }
    if (!parsed?.lines || !Array.isArray(parsed.lines) || !parsed?.title) {
      console.error('Invalid response structure', aiResult);
      throw new Error('Invalid script format from model');
    }
    const podcastTitle = parsed.title;
    // Clean speaker labels from text
    const cleanSpeakerLabel = (text)=>{
      // Remove speaker labels at the beginning: "Host:", "Expert:", "Alex:", "Sophia:"
      return text.replace(/^(Host|Expert|Alex|Sophia):\s*/i, '').trim();
    };
    // Post-process: calculate estimated seconds based on word count (140 WPM for Kokoro TTS)
    const wordsToSeconds = (text)=>{
      const wordCount = text.split(' ').filter((word)=>word.length > 0).length;
      const minutes = wordCount / 140; // 140 WPM
      return Math.max(3, Math.round(minutes * 60)); // Minimum 3 seconds per line
    };
    const scriptLines = [];
    let totalEstSeconds = 0;
    let totalWords = 0;
    for (const line of parsed.lines){
      const segIdx = typeof line.segmentIndex === 'number' ? line.segmentIndex : 0;
      const seg = segments[segIdx] || segments[0];
      const cleanedText = cleanSpeakerLabel(line.text);
      const estSeconds = wordsToSeconds(cleanedText);
      const wordCount = cleanedText.split(' ').filter((word)=>word.length > 0).length;
      scriptLines.push({
        speaker: line.speaker,
        voice: line.speaker === 'host' ? 'af_heart' : [
          'af_heart',
          'am_michael'
        ],
        text: cleanedText,
        estSeconds,
        segmentIndex: segIdx,
        style: seg?.speakerStyle
      });
      totalEstSeconds += estSeconds;
      totalWords += wordCount;
    }
    console.log(`Generated ${scriptLines.length} lines across ${segments.length} segments; ${totalWords} words, ${totalEstSeconds}s (${Math.round(totalEstSeconds / 60)}min actual)`);
    const scriptData = {
      scriptId: `temp-${Date.now()}`,
      scriptLines,
      totalEstSeconds,
      totalWords,
      segmentCount: segments.length,
      actualMinutes: Math.round(totalEstSeconds / 60 * 10) / 10
    };
    // If podcastId provided, save script data and mark complete
    if (podcastId) {
      console.log(`Generated podcast title: "${podcastTitle}"`);
      // Save script data, title, and mark script complete
      await supabase.from('podcasts').update({
        script_data: scriptData,
        title: podcastTitle,
        status: 'script_complete'
      }).eq('id', podcastId);
      // Trigger audio generation step
      const customAuthKey = Deno.env.get('PODCAST_SCRIPT_AUTH_KEY');
      if (!customAuthKey) {
        // Script generation succeeded; just cannot chain to the audio step
        console.error('PODCAST_SCRIPT_AUTH_KEY is not configured, cannot trigger audio generation');
      } else {
      const processResponse = await fetch(`${supabaseUrl}/functions/v1/process-podcast-jobs`, {
        method: 'POST',
        headers: {
          'X-Custom-Auth': customAuthKey,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          podcastId: podcastId,
          step: 'script_complete'
        })
      });
      if (!processResponse.ok) {
        console.error('Failed to trigger audio generation:', await processResponse.text());
      // Don't throw error - script generation was successful
      }
      }
    }
    return new Response(JSON.stringify(scriptData), {
      headers: corsHeaders
    });
  } catch (error) {
    const errorMsg = error instanceof Error ? error.message : String(error);
    console.error('❌ [PODCAST-SCRIPT] Error:', errorMsg);
    console.error('❌ [PODCAST-SCRIPT] Stack:', error instanceof Error ? error.stack : 'no stack');
    // If podcastId provided, update status to failed
    try {
      const body = await req.clone().json();
      if (body.podcastId && podcastAccessVerified) {
        const supabaseUrl = Deno.env.get('SUPABASE_URL');
        const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
        if (supabaseUrl && supabaseKey) {
          const supabase = createClient(supabaseUrl, supabaseKey);
          await supabase.from('podcasts').update({
            status: 'failed_script',
            error_internal: `Script generation error: ${errorMsg}`
          }).eq('id', body.podcastId);
        }
      }
    } catch (updateError) {
      console.error('Failed to update error status:', updateError);
    }
    return new Response(JSON.stringify({
      error: errorMsg
    }), {
      status: 500,
      headers: corsHeaders
    });
  }
});
