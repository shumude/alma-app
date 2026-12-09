// /supabase/functions/qa/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { logCost, extractOpenRouterCost } from '../_shared/cost-tracker.ts';
import { resolveCaller } from '../_shared/auth.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
// Use Mistral Nemo via OpenRouter (switches to Gemma 3 if images provided)
const DEFAULT_MODEL = "mistralai/mistral-nemo";
const VISION_MODEL = "google/gemma-3-12b-it";
// --- CORS helper (content type selectable) ---
const cors = (body, status = 200, contentType = "text/plain")=>new Response(body, {
    status,
    headers: {
      "Content-Type": contentType,
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, content-type"
    }
  });
// --- Instructions ---
const INSTRUCTIONS = `Answer the user's question sufficiently but don't over-explain, this is likely a learner that is a beginner in the topic, treat them as such.
You may use three inputs: source_text (primary), chat_history (secondary), images (if provided), and general knowledge.
- Prefer content provided, either photos or source_text.
- If images are provided, analyze them as part of the context.`;
function formatChatHistory(chatHistory = []) {
  if (!Array.isArray(chatHistory) || chatHistory.length === 0) return [];
  // Client sends last 14 exchanges, convert to OpenAI message format
  // No need to slice again since client already limits it
  return chatHistory.flatMap((item) => [
    { role: "user", content: item?.question ?? "" },
    { role: "assistant", content: item?.answer ?? "" }
  ]);
}
function formatImageContent(images = []) {
  if (!Array.isArray(images) || images.length === 0) return [];
  return images.map((img)=>({
      type: "image_url",
      image_url: {
        url: `data:${img.mimeType};base64,${img.base64}`
      }
    }));
}
async function safeJson(res) {
  const txt = await res.text();
  try {
    return JSON.parse(txt);
  } catch  {
    return {
      raw: txt
    };
  }
}
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") return cors("");

  // Initialize Supabase client for database operations
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !supabaseKey) {
    return cors("Server configuration error", 500);
  }
  const supabase = createClient(supabaseUrl, supabaseKey);

  try {
    const apiKey = Deno.env.get("OPENROUTER_API_KEY");
    if (!apiKey) {
      return cors("OPENROUTER_API_KEY is not set in environment", 500);
    }
    const { question, scopeText, chatHistory = [], images = [], userId: bodyUserId } = await req.json();
    if (!question || typeof question !== "string") {
      return cors("Question is required and must be a string", 400);
    }
    const sourceText = typeof scopeText === "string" ? scopeText : "";
    const formattedHistory = formatChatHistory(chatHistory);

    // Acting user: verified JWT (body userId is only honored on trusted internal calls)
    const userId = await resolveCaller(req, bodyUserId);
    if (!userId) {
      return cors("User authentication required", 401);
    }

    const hasImages = Array.isArray(images) && images.length > 0;

    // Check ask limits based on whether it's photo or text
    // Use user_usage_tracking table directly (edge function has service role access)
    const askLimitField = hasImages ? 'photo_asks_used' : 'text_asks_used';
    const askLimitName = hasImages ? 'photo_asks_limit' : 'text_asks_limit';

    const { data: usageData, error: usageError } = await supabase
      .from('user_usage_tracking')
      .select(`${askLimitField}, ${askLimitName}`)
      .eq('user_id', userId)
      .order('period_start', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (usageError && usageError.code !== 'PGRST116') {
      console.error('[QA] Failed to check ask limits:', usageError);
      return cors("Failed to check usage limits", 500);
    }

    if (usageData) {
      const used = usageData[askLimitField] || 0;
      const limit = usageData[askLimitName] || 0;

      console.log(`[QA] Ask limit check: used=${used}, limit=${limit}, hasImages=${hasImages}`);

      if (used >= limit) {
        console.log('[QA] Ask limit reached, returning 402');
        return cors(JSON.stringify({
          error: "ask_limit_reached",
          message: hasImages
            ? `You've reached your photo question limit (${limit}/month). Upgrade to Plus for unlimited questions.`
            : `You've reached your text question limit (${limit}/month). Upgrade to Plus for unlimited questions.`,
          used,
          limit
        }), 402, "application/json");
      }
    }

    // Check if user has minimum credits before processing
    const { data: creditCheck, error: creditCheckError } = await supabase
      .rpc('check_min_credits', { p_user_id: userId, p_minimum: 10 });

    if (creditCheckError) {
      console.error('[QA] Credit check failed:', creditCheckError);
      return cors("Failed to check credit balance", 500);
    }

    if (!creditCheck.has_credits) {
      return cors(JSON.stringify({
        error: "insufficient_credits",
        message: "You need at least 10 credits to ask a question. Watch an ad to earn more credits.",
        balance: creditCheck.balance
      }), 402, "application/json");
    }
    const model = hasImages ? VISION_MODEL : DEFAULT_MODEL;

    // Build messages array with proper chat history format
    const messages = [
      {
        role: "system",
        content: INSTRUCTIONS
      },
      {
        role: "user",
        content: `source_text (may be empty):\n${sourceText.slice(0, 12000)}`
      },
      ...formattedHistory,  // Insert formatted chat history as proper message objects
      {
        role: "user",
        content: hasImages ? [
          {
            type: "text",
            text: question
          },
          ...formatImageContent(images)
        ] : question
      }
    ];
    const payload = {
      model,
      messages,
      temperature: 0.2,
      max_tokens: 800,
      stream: false,
      usage: { include: true }
    };
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload)
    });
    const data = await safeJson(response);
    if (!response.ok) {
      console.error("OpenRouter error:", data);
      // Return text error to keep interface simple
      return cors("I couldn't answer due to an AI service error.", response.status);
    }

    // Extract cost from OpenRouter response
    const { cost, tokenUsage } = extractOpenRouterCost(data);

    // Log cost to database (for internal analytics)
    if (cost > 0) {
      try {
        await logCost({
          userId,
          eventType: 'qa',
          sourceType: hasImages ? 'photo' : 'text',
          provider: 'openrouter',
          model,
          costDollars: cost,
          tokenUsage,
          metadata: {
            question_length: question.length,
            has_chat_history: chatHistory.length > 0,
            images_count: hasImages ? images.length : 0
          }
        });
        console.log('[QA] Cost logged successfully');
      } catch (error) {
        console.error('[QA] Failed to log cost:', error);
      }
    }

    // Deduct credits from user balance (server-side conversion from cost to credits)
    if (cost > 0) {
      const { data: deductResult, error: deductError } = await supabase
        .rpc('deduct_credits_internal', {
          p_user_id: userId,
          p_cost_dollars: cost,
          p_action_type: hasImages ? 'photo' : 'qa'  // Use 'photo' for photo QA, 'qa' for text QA
        });

      if (deductError) {
        console.error('[QA] Failed to deduct credits:', deductError);
        return cors("Failed to process credit deduction", 500);
      }

      if (!deductResult?.success) {
        return cors(JSON.stringify({
          error: "credit_deduction_failed",
          message: "Failed to deduct credits"
        }), 500, "application/json");
      }

      console.log('[QA] Credits deducted successfully, new balance:', deductResult.new_balance);
    }

    // OpenRouter (OpenAI-compatible): choices[0].message.content
    const answer = data?.choices?.[0]?.message?.content ?? "";
    const finalText = typeof answer === "string" && answer.trim().length > 0 ? answer.trim() : "I don't have enough context to answer confidently.";

    return cors(finalText, 200, "text/plain");
  } catch (error) {
    console.error("QA edge error:", error);
    return cors("Q&A failed.", 500);
  }
});
