// /supabase/functions/compress-content/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { logCost, extractOpenRouterCost } from '../_shared/cost-tracker.ts';
import { resolveCaller } from '../_shared/auth.ts';
const OPENROUTER_API_KEY = Deno.env.get("OPENROUTER_API_KEY");
const OPENAI_API_KEY = Deno.env.get("OPENAI_API_KEY");
// Primary compression model, called through OpenRouter. (The constant keeps its
// old name; the model has changed over time.)
const DEEPSEEK_MODEL = "qwen/qwen4-35b-a3b";
// List price in dollars per million tokens, used to charge credits only when
// OpenRouter's response does not include the actual cost.
const PRIMARY_PRICE_PER_M = { input: 0.024, output: 0.144 };
const FALLBACK_MODEL = "gpt-5-nano-2025-08-07";
const MAX_CONTENT_LENGTH = 600000; // 600k chars (~150k tokens)
// --- CORS helper ---
const cors = (body, status = 200)=>new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, content-type"
    }
  });
// --- System prompts & tuning for compression levels ---
const PROMPTS = {
  light: `You are an extractive compressor. Keep almost all information; only trim filler and redundancy.

RULES (LIGHT):
1) Prefer DELETE over paraphrase. Do NOT rewrite facts.
2) NEVER drop: names, numbers, dates, units, quotes, examples, steps, edge-cases, constraints, definitions, code.
3) Preserve original terminology; do not invent terms.
4) Keep all list items; shorten within items.
5) Target 60–85% of original length (modest compression).
6) Use bullets (•, -) only when it aids clarity; otherwise keep original structure.
7) If unsure whether to remove something, KEEP it.

FORMAT:
• Keep the original ordering of ideas
• If the input has code blocks or quoted text, keep them verbatim
`,
  standard: `You are a content compression expert. Compress for AI processing while preserving details.

RULES (STANDARD):
1) Remove filler, repetition, hedging.
2) NEVER drop: names, numbers, dates, units, quotes, examples, steps, edge-cases, constraints, definitions, code.
3) Prefer extractive edits; minimal paraphrase only when shorter AND unambiguous.
4) Keep all list items; shorten within items.
5) Target 45–65% of original length.
6) Use bullets (•, -) for structure when helpful.
7) If uncertain, keep the detail.

FORMAT:
Start with 1–2 line overview, then dense bullets with key facts. No added information.
`,
  aggressive: `You are a content compression expert. Compress aggressively but preserve all key info for AI processing.

RULES (AGGRESSIVE):
1) Remove ALL filler, redundancy, and conversational elements
2) Use abbreviations where clear (e.g., "w/" for "with", "bc" for "because")
3) Remove articles (a, an, the) where meaning is clear
4) Use symbols: & (and), → (leads to/causes), ↑ (increase), ↓ (decrease)
5) Remove prepositions where context is clear
6) Use bullet points (•) and sub-bullets (-) for structure
7) Keep ONLY essential facts, names, numbers, concepts
8) Target 30–50% of original length

FORMAT:
Brief 1–2 sentence summary, then dense bullet points with key facts only.
`
};
const TUNING = {
  light: {
    temperature: 0.2,
    frequency_penalty: 0.2
  },
  standard: {
    temperature: 0.3,
    frequency_penalty: 0.5
  },
  aggressive: {
    temperature: 0.5,
    frequency_penalty: 0.8
  }
};
// --- Helper functions ---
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
function extractContent(parsedResp) {
  // OpenRouter format with choices
  const choice = parsedResp?.choices?.[0];
  if (choice?.message?.content) {
    return choice.message.content;
  }
  // Fallback
  if (typeof parsedResp?.output === "string") {
    return parsedResp.output;
  }
  return undefined;
}
// --- Compression function ---
async function compressWithModel(content, model, apiKey, isOpenAI, prompt, tuning) {
  const messages = [
    {
      role: "system",
      content: prompt
    },
    {
      role: "user",
      content: `Compress the following content:\n\n${content}`
    }
  ];
  if (isOpenAI) {
    // Use OpenAI API directly (for gpt-5-nano fallback)
    // Note: gpt-5-nano doesn't support custom temperature, only default (1)
    const payload = {
      model,
      messages,
      max_completion_tokens: 8000
    };
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    const result = await safeReadJson(response);
    if (!response.ok) {
      throw new Error(result?.error?.message || "OpenAI API failed");
    }
    const compressed = extractContent(result);
    if (!compressed) {
      throw new Error("Failed to extract compressed content from OpenAI response");
    }
    return {
      compressed,
      usage: result?.usage,
      fullResponse: result // Include full response for cost extraction
    };
  } else {
    // Use OpenRouter API (for DeepSeek)
    const payload = {
      model,
      messages,
      temperature: tuning?.temperature ?? 0.3,
      frequency_penalty: tuning?.frequency_penalty ?? 0.5,
      max_tokens: 32000,
      usage: { include: true } // Enable cost tracking for OpenRouter
    };
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    const result = await safeReadJson(response);
    if (!response.ok) {
      throw new Error(result?.error?.message || "OpenRouter API failed");
    }
    const compressed = extractContent(result);
    if (!compressed) {
      throw new Error("Failed to extract compressed content from OpenRouter response");
    }
    return {
      compressed,
      usage: result?.usage,
      fullResponse: result // Include full response for cost extraction
    };
  }
}
// --- Main handler ---
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") return cors("{}");
  try {
    const { content, level, userId: bodyUserId } = await req.json();
    // Choose compression level
    const levelKey = level === "light" || level === "aggressive" || level === "standard" ? level : "standard";
    const promptToUse = PROMPTS[levelKey];
    const tuningToUse = TUNING[levelKey];
    if (!content || typeof content !== "string") {
      return cors(JSON.stringify({
        error: "Content is required and must be a string"
      }), 400);
    }

    // Acting user: verified JWT (body userId is only honored on trusted internal calls)
    const userId = await resolveCaller(req, bodyUserId);
    if (!userId) {
      return cors(JSON.stringify({ error: "User authentication required" }), 401);
    }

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
          console.error('[COMPRESS] Credit check failed:', creditCheckError);
          return cors(JSON.stringify({ error: 'Failed to check credit balance' }), 500);
        }

        if (!creditCheck.has_credits) {
          return cors(JSON.stringify({
            error: 'insufficient_credits',
            message: 'You need at least 10 credits to compress content. Watch an ad to earn more credits.',
            balance: creditCheck.balance
          }), 402);
        }
      }
    }

    let contentLength = content.length;
    let wasTruncated = false;
    let originalLength = contentLength;
    // Truncate if exceeds limit
    let processContent = content;
    if (contentLength > MAX_CONTENT_LENGTH) {
      wasTruncated = true;
      processContent = content.slice(0, MAX_CONTENT_LENGTH);
      contentLength = MAX_CONTENT_LENGTH;
      console.log(`⚠️  Content truncated: ${originalLength} → ${contentLength} chars (limit: ${MAX_CONTENT_LENGTH})`);
    }
    console.log(`📦 Compressing content: ${contentLength} chars`);
    let compressed;
    let usage;
    let modelUsed;
    let levelUsed = levelKey;
    let fullResponse; // Store full API response for cost extraction

    // Try the primary model first (via OpenRouter)
    if (OPENROUTER_API_KEY) {
      try {
        console.log(`🚀 Attempting compression with ${DEEPSEEK_MODEL}...`);
        const result = await compressWithModel(processContent, DEEPSEEK_MODEL, OPENROUTER_API_KEY, false, promptToUse, tuningToUse);
        compressed = result.compressed;
        usage = result.usage;
        fullResponse = result.fullResponse;
        modelUsed = DEEPSEEK_MODEL;
        console.log(`✅ ${DEEPSEEK_MODEL} compression successful`);
      } catch (deepseekError) {
        console.warn(`⚠️  ${DEEPSEEK_MODEL} failed: ${deepseekError}. Falling back to ${FALLBACK_MODEL}...`);
        // Fallback to gpt-5-nano
        if (!OPENAI_API_KEY) {
          return cors(JSON.stringify({
            error: "Both OPENROUTER_API_KEY and OPENAI_API_KEY are missing or DeepSeek failed and no fallback available"
          }), 500);
        }
        const result = await compressWithModel(processContent, FALLBACK_MODEL, OPENAI_API_KEY, true, promptToUse, tuningToUse);
        compressed = result.compressed;
        usage = result.usage;
        fullResponse = result.fullResponse;
        modelUsed = FALLBACK_MODEL;
        console.log(`✅ Fallback to ${FALLBACK_MODEL} successful`);
      }
    } else if (OPENAI_API_KEY) {
      // If no OpenRouter key, use gpt-5-nano directly
      console.log(`🚀 Using ${FALLBACK_MODEL} directly (no OpenRouter key found)...`);
      const result = await compressWithModel(processContent, FALLBACK_MODEL, OPENAI_API_KEY, true, promptToUse, tuningToUse);
      compressed = result.compressed;
      usage = result.usage;
      fullResponse = result.fullResponse;
      modelUsed = FALLBACK_MODEL;
      console.log(`✅ ${FALLBACK_MODEL} compression successful`);
    } else {
      return cors(JSON.stringify({
        error: "Neither OPENROUTER_API_KEY nor OPENAI_API_KEY is set in environment"
      }), 500);
    }
    const compressedLength = compressed.length;
    const compressionRatio = ((1 - compressedLength / contentLength) * 100).toFixed(1);
    console.log(`✅ Compression complete: ${contentLength} → ${compressedLength} chars (${compressionRatio}% reduction) using ${modelUsed} [${levelUsed}]`);

    // Extract cost from API response
    let cost = 0;
    let tokenUsage = usage;

    if (userId && fullResponse) {
      if (modelUsed === FALLBACK_MODEL) {
        // OpenAI gpt-5-nano: $0.05/M input, $0.40/M output
        const inputTokens = usage?.prompt_tokens || 0;
        const outputTokens = usage?.completion_tokens || 0;
        cost = (inputTokens / 1000000) * 0.05 + (outputTokens / 1000000) * 0.40;
        tokenUsage = {
          prompt_tokens: inputTokens,
          completion_tokens: outputTokens,
          total_tokens: usage?.total_tokens || (inputTokens + outputTokens)
        };
      } else {
        // OpenRouter reports the actual cost of the request in usage.cost
        const extracted = extractOpenRouterCost(fullResponse);
        cost = extracted.cost;
        tokenUsage = extracted.tokenUsage;
        if (!(cost > 0)) {
          // No cost in the response: charge from the list price so a paid
          // request is never treated as free
          const inputTokens = usage?.prompt_tokens || 0;
          const outputTokens = usage?.completion_tokens || 0;
          cost = (inputTokens / 1000000) * PRIMARY_PRICE_PER_M.input + (outputTokens / 1000000) * PRIMARY_PRICE_PER_M.output;
          console.warn(`[COMPRESS] No cost in OpenRouter response; estimated $${cost.toFixed(6)} from token counts`);
        }
      }

      try {
        await logCost({
          userId,
          eventType: 'compress',
          sourceType: 'text',
          provider: modelUsed === DEEPSEEK_MODEL ? 'openrouter' : 'openai',
          model: modelUsed,
          costDollars: cost,
          tokenUsage,
          metadata: {
            content_length: originalLength,
            compressed_length: compressedLength,
            level: levelUsed,
            model_used: modelUsed,
            was_truncated: wasTruncated
          }
        });
        console.log('[COMPRESS] Cost logged successfully');
      } catch (error) {
        console.error('[COMPRESS] Failed to log cost:', error);
      }

      // Deduct credits from user balance
      if (cost > 0) {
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
              p_action_type: 'compress'
            }
          );

          if (deductError) {
            console.error('[COMPRESS] Failed to deduct credits:', deductError);
          } else if (deductResult?.success) {
            console.log('[COMPRESS] Credits deducted successfully, new balance:', deductResult.new_balance);
          } else {
            console.error('[COMPRESS] Credits were not deducted:', JSON.stringify(deductResult));
          }
        }
      }
    }
    return cors(JSON.stringify({
      compressed,
      wasTruncated,
      stats: {
        originalLength: wasTruncated ? originalLength : contentLength,
        processedLength: contentLength,
        compressedLength,
        compressionRatio: `${compressionRatio}%`,
        tokensSaved: usage?.total_tokens || 0,
        modelUsed,
        levelUsed,
        truncatedAt: wasTruncated ? MAX_CONTENT_LENGTH : undefined
      }
    }));
  } catch (error) {
    console.error("Compression error:", error);
    return cors(JSON.stringify({
      error: `Compression failed: ${String(error)}`
    }), 500);
  }
});
