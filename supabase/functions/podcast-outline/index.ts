// /supabase/functions/podcast-outline/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { logCost, extractOpenRouterCost } from '../_shared/cost-tracker.ts';
import { getVerifiedUserId } from '../_shared/auth.ts';
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Content-Type": "application/json"
};
const MODEL = Deno.env.get("OPENROUTER_MODEL") ?? "openai/gpt-5-nano";
const PODCAST_OUTLINE_SCHEMA = {
  type: "object",
  required: [
    "segments"
  ],
  properties: {
    segments: {
      type: "array",
      minItems: 3,
      maxItems: 6,
      items: {
        type: "object",
        required: [
          "label",
          "summary",
          "suggestedPaths",
          "estSeconds",
          "speakerStyle"
        ],
        properties: {
          label: {
            type: "string",
            minLength: 3,
            maxLength: 80
          },
          summary: {
            type: "string",
            minLength: 20,
            maxLength: 200
          },
          suggestedPaths: {
            type: "array",
            items: {
              type: "string"
            },
            minItems: 1,
            maxItems: 5
          },
          estSeconds: {
            type: "integer",
            minimum: 60,
            maximum: 900
          },
          speakerStyle: {
            type: "string",
            enum: [
              "host_intro",
              "expert_explain",
              "dialogue",
              "host_transition",
              "expert_deep_dive"
            ]
          }
        },
        additionalProperties: false
      }
    }
  },
  additionalProperties: false
};
function formatImageContent(images = []) {
  if (!Array.isArray(images) || images.length === 0) return [];
  return images.map((img)=>({
      type: "image_url",
      image_url: {
        url: `data:${img.mimeType};base64,${img.base64}`
      }
    }));
}
function makePrompt(content, targetSegments, durationTargetMin, avgSecondsPerSegment, focusContext, excludeContext) {
  return `Create a 2-person podcast outline for the content below. This will be a conversational dialogue between a Host and an Expert.

Produce exactly ${targetSegments} segments that reflect specific topics/concepts from the content.

Target total duration: ${durationTargetMin} minutes (~${durationTargetMin * 60} seconds)
Average per segment: ~${avgSecondsPerSegment} seconds

SPEAKER STYLES (assign one per segment):
- "host_intro": Host introduces the topic warmly, sets context for listeners
- "expert_explain": Expert provides clear, detailed explanations of key concepts
- "dialogue": Natural back-and-forth conversation with questions and responses
- "host_transition": Host bridges between topics and guides the conversation flow
- "expert_deep_dive": Expert explores technical details and nuanced aspects

Requirements:
- Analyze the actual content and images (if provided) to create segments that reflect specific topics/concepts
- Use engaging titles that would work well for conversational dialogue
- Write summaries that consider how two people would discuss this topic
- Suggest relevant paths/topics that support natural conversation
- Assign appropriate speaker styles to create good dialogue flow
- Distribute time appropriately based on content complexity
- Ensure a natural progression from introduction → core discussion → conclusion
${focusContext}
${excludeContext}

Content:
${content}

Return a JSON object with an array 'segments', where each segment has: label, summary, suggestedPaths, estSeconds, and speakerStyle.`;
}
// helper: safely parse JSON responses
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
// helper: call OpenRouter API
async function callOpenRouter(body) {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${Deno.env.get("OPENROUTER_API_KEY")}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  return await safeReadJson(res);
}
Deno.serve(async (req)=>{
  // CORS preflight
  if (req.method === "OPTIONS") {
    return new Response("ok", {
      headers: corsHeaders
    });
  }
  try {
    const body = await req.json();
    const { sourceId, durationTargetMin = 10, focusPaths = [], excludeKeywords = [], content, images = [] } = body;
    // Validate input - content can be empty for photo sources with images
    const hasImages = Array.isArray(images) && images.length > 0;

    // Acting user: verified JWT only (this function is never called internally)
    const userId = await getVerifiedUserId(req);
    if (!userId) {
      return new Response(JSON.stringify({ error: "User authentication required" }), {
        status: 401,
        headers: corsHeaders
      });
    }

    // Check if user has minimum credits before processing
    if (userId) {
      const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2.39.3');
      const supabaseUrl = Deno.env.get('SUPABASE_URL');
      const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
      if (supabaseUrl && supabaseKey) {
        const supabase = createClient(supabaseUrl, supabaseKey);
        const { data: creditCheck, error: creditCheckError } = await supabase
          .rpc('check_min_credits', { p_user_id: userId, p_minimum: 40 });

        if (creditCheckError) {
          console.error('[PODCAST-OUTLINE] Credit check failed:', creditCheckError);
          return new Response(JSON.stringify({ error: 'Failed to check credit balance' }), {
            status: 500,
            headers: corsHeaders
          });
        }

        if (!creditCheck.has_credits) {
          return new Response(JSON.stringify({
            error: 'insufficient_credits',
            message: 'You don\'t have enough credits to generate a podcast. Upgrade to Plus or watch an ad.',
            balance: creditCheck.balance
          }), {
            status: 402,
            headers: corsHeaders
          });
        }
      }
    }

    if (!hasImages && (!content || typeof content !== "string")) {
      return new Response(JSON.stringify({
        error: "Content is required for 2-person podcast outline generation or provide images"
      }), {
        status: 400,
        headers: corsHeaders
      });
    }
    if (!Deno.env.get("OPENROUTER_API_KEY")) {
      return new Response(JSON.stringify({
        error: "OpenRouter API key not configured"
      }), {
        status: 500,
        headers: corsHeaders
      });
    }
    // Compute segments/seconds
    const totalSeconds = Math.max(60, Number(durationTargetMin) * 60);
    // keep between 3 and 6 segments
    const targetSegments = Math.min(6, Math.max(3, Math.round(Number(durationTargetMin) / 3)));
    const avgSecondsPerSegment = Math.max(60, Math.round(totalSeconds / targetSegments));
    const focusContext = Array.isArray(focusPaths) && focusPaths.length ? `Focus particularly on these topics: ${focusPaths.join(", ")}` : "";
    const excludeContext = Array.isArray(excludeKeywords) && excludeKeywords.length ? `Avoid or minimize discussion of: ${excludeKeywords.join(", ")}` : "";
    const prompt = makePrompt(content, targetSegments, durationTargetMin, avgSecondsPerSegment, focusContext, excludeContext);
    if (hasImages) {
      console.log(`Podcast outline: including ${images.length} image(s)`);
    }
    // Build content for user message (supports images)
    const userContent = hasImages ? [
      {
        type: "text",
        text: prompt
      },
      ...formatImageContent(images)
    ] : prompt;
    // OpenRouter Chat Completions payload with structured output
    const payload = {
      model: MODEL,
      messages: [
        {
          role: "system",
          content: "You are an expert podcast producer who creates detailed 2-person conversational outlines. Follow the schema strictly and assign appropriate speaker styles for natural dialogue flow. Analyze any provided images as part of the content context."
        },
        {
          role: "user",
          content: userContent
        }
      ],
      max_tokens: 800,
      usage: { include: true }, // Enable cost tracking
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "podcast_outline_2person",
          schema: PODCAST_OUTLINE_SCHEMA,
          strict: true
        }
      },
      provider: {
        order: [
          "openai"
        ],
        allow_fallbacks: false,
        require_parameters: true
      },
      reasoning: {
        effort: "minimal"
      }
    };
    const resp = await callOpenRouter(payload);
    if (resp?.error) {
      console.error("OpenRouter API error:", resp.error);
      return new Response(JSON.stringify({
        error: resp.error.message || "OpenRouter API error"
      }), {
        status: 400,
        headers: corsHeaders
      });
    }

    // Extract cost from OpenRouter response
    const { cost, tokenUsage } = extractOpenRouterCost(resp);

    // Log cost to database
    console.log(`[OUTLINE] Cost tracking - userId: ${userId}, cost: ${cost}`);
    if (userId && cost > 0) {
      try {
        await logCost({
          userId,
          eventType: 'podcast_outline',
          sourceType: hasImages ? 'photo' : 'text',
          provider: 'openrouter',
          model: MODEL,
          costDollars: cost,
          tokenUsage,
          metadata: {
            source_id: sourceId,
            duration_target_min: durationTargetMin,
            images_count: hasImages ? images.length : 0
          }
        });
        console.log('[OUTLINE] Cost logged successfully');
      } catch (error) {
        console.error('[OUTLINE] Failed to log cost:', error);
      }
    } else {
      console.warn(`[OUTLINE] Skipping cost log - userId: ${userId}, cost: ${cost}`);
    }

    // Deduct credits from user balance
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
            p_action_type: 'podcast_outline'
          }
        );

        if (deductError) {
          console.error('[PODCAST-OUTLINE] Failed to deduct credits:', deductError);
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

        console.log('[PODCAST-OUTLINE] Credits deducted successfully, new balance:', deductResult.new_balance);
      }
    }

    // Extract structured JSON from response
    let structured;
    try {
      const content = resp?.choices?.[0]?.message?.content;
      if (!content) {
        throw new Error("No content in response");
      }
      structured = typeof content === "string" ? JSON.parse(content) : content;
    } catch (e) {
      console.error("Failed to parse structured output:", e);
      return new Response(JSON.stringify({
        error: "Failed to parse outline response"
      }), {
        status: 502,
        headers: corsHeaders
      });
    }
    // validate minimal shape
    if (!Array.isArray(structured.segments) || structured.segments.length < 1) {
      console.error("Structured output has invalid 'segments':", structured);
      return new Response(JSON.stringify({
        error: "Invalid structured output shape",
        details: structured
      }), {
        status: 502,
        headers: corsHeaders
      });
    }
    // Ensure all segments have speaker styles (fallback assignment if missing)
    const speakerStyles = [
      "host_intro",
      "expert_explain",
      "dialogue",
      "host_transition",
      "expert_deep_dive"
    ];
    structured.segments = structured.segments.map((segment, index)=>{
      if (!segment.speakerStyle || !speakerStyles.includes(segment.speakerStyle)) {
        // Assign appropriate fallback based on position
        if (index === 0) segment.speakerStyle = "host_intro";
        else if (index === structured.segments.length - 1) segment.speakerStyle = "host_transition";
        else segment.speakerStyle = index % 2 === 1 ? "expert_explain" : "dialogue";
      }
      return segment;
    });
    console.log(`Generated podcast outline: ${structured.segments.length} segments with speaker styles`);
    // Return the structured outline directly
    return new Response(JSON.stringify(structured), {
      status: 200,
      headers: corsHeaders
    });
  } catch (err) {
    console.error("2-person podcast outline generation error:", err);
    return new Response(JSON.stringify({
      error: `Failed to generate 2-person podcast outline: ${String(err)}`
    }), {
      status: 500,
      headers: corsHeaders
    });
  }
});
