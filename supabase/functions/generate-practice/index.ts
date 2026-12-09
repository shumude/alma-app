// supabase/functions/generate-practice/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from 'jsr:@supabase/supabase-js@2';
import { logCost } from '../_shared/cost-tracker.ts';
import { getVerifiedUserId } from '../_shared/auth.ts';
const MODEL = "gpt-5-nano-2025-08-07";
// ---------- CORS ----------
const cors = (body, status = 200)=>new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, content-type"
    }
  });
// ---------- Utils ----------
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
function clampCount(count, min, max, defaultVal) {
  const n = Math.floor(Number(count) || defaultVal);
  return Math.max(min, Math.min(max, n));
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
// ---------- JSON Schema for Practice Generation ----------
function getPracticeSchema(flashcardCount, quizCount) {
  return {
    name: "PracticeGeneration",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "flashcards",
        "quiz"
      ],
      properties: {
        flashcards: {
          type: "array",
          minItems: Math.max(1, flashcardCount - 5),
          maxItems: flashcardCount + 5,
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "question",
              "answer"
            ],
            properties: {
              question: {
                type: "string",
                maxLength: 200,
                description: "Clear, concise question for the front of the flashcard"
              },
              answer: {
                type: "string",
                maxLength: 500,
                description: "Comprehensive answer for the back of the flashcard"
              }
            }
          }
        },
        quiz: {
          type: "object",
          additionalProperties: false,
          required: [
            "title",
            "questions"
          ],
          properties: {
            title: {
              type: "string",
              maxLength: 100,
              description: "Title for the quiz based on the content"
            },
            questions: {
              type: "array",
              minItems: Math.max(1, quizCount - 3),
              maxItems: quizCount + 3,
              items: {
                type: "object",
                additionalProperties: false,
                required: [
                  "question",
                  "options",
                  "correctAnswer"
                ],
                properties: {
                  question: {
                    type: "string",
                    maxLength: 250,
                    description: "Clear, unambiguous quiz question"
                  },
                  options: {
                    type: "array",
                    minItems: 4,
                    maxItems: 4,
                    items: {
                      type: "string",
                      maxLength: 150,
                      description: "Answer option"
                    },
                    description: "Exactly 4 answer options"
                  },
                  correctAnswer: {
                    type: "integer",
                    minimum: 0,
                    maximum: 3,
                    description: "Index of the correct answer (0-3)"
                  }
                }
              }
            }
          }
        }
      }
    }
  };
}
// ---------- System Prompt ----------
function getSystemPrompt(flashcardCount, quizCount) {
  return `You are an expert educational content creator. Generate high-quality practice materials from the provided content.

TASK: Create ${flashcardCount} flashcards and ${quizCount} quiz questions.

FLASHCARD GUIDELINES:
- Questions should be clear and focused on key concepts
- Answers should be comprehensive but concise
- Cover different aspects of the content
- Use active recall principles (test understanding, not just memory)

QUIZ GUIDELINES:
- Questions should have exactly 4 options
- Only ONE option should be clearly correct
- Wrong options should be plausible but distinctly incorrect
- DO NOT include option letters (A), B), C), D) in the option text - just provide the plain text
- Cover key concepts from the content
- Avoid trick questions - test understanding clearly

CONTENT COVERAGE:
- Distribute questions across the entire content
- Focus on important concepts, facts, and relationships
- Include both foundational and advanced topics
- Ensure flashcards and quiz questions don't duplicate each other

OUTPUT FORMAT:
Return a JSON object with:
- "flashcards": array of flashcard objects with "question" and "answer"
- "quiz": object with "title" and "questions" array (each question has "question", "options", and "correctAnswer")`;
}
// ---------- OpenAI API Call ----------
async function callOpenAI(body) {
  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${Deno.env.get("OPENAI_API_KEY")}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });
  const json = await safeReadJson(res);
  return {
    status: res.status,
    json
  };
}
// ---------- Main Generation Function ----------
async function generatePractice(content, flashcardCount, quizCount, images = [], userId, sourceId) {
  const systemPrompt = getSystemPrompt(flashcardCount, quizCount);
  const schema = getPracticeSchema(flashcardCount, quizCount);
  const hasImages = Array.isArray(images) && images.length > 0;
  if (hasImages) {
    console.log(`🖼️ [PRACTICE] Including ${images.length} image(s) in request`);
  }
  const userContent = hasImages ? [
    {
      type: "text",
      text: `Generate ${flashcardCount} flashcards and ${quizCount} quiz questions from the following content:\n\n${content.slice(0, 12000)}`
    },
    ...formatImageContent(images)
  ] : `Generate ${flashcardCount} flashcards and ${quizCount} quiz questions from the following content:\n\n${content.slice(0, 12000)}`;
  const messages = [
    {
      role: "system",
      content: systemPrompt
    },
    {
      role: "user",
      content: userContent
    }
  ];
  const requestBody = {
    model: MODEL,
    messages,
    max_completion_tokens: 3000,
    response_format: {
      type: "json_schema",
      json_schema: schema
    },
    reasoning_effort: "minimal"
  };
  console.log("🎯 [PRACTICE] Calling OpenAI API...");
  const { json } = await callOpenAI(requestBody);
  // Check for API errors
  if (json?.error) {
    const errorMsg = json.error.message || String(json.error);
    console.error("❌ [PRACTICE] OpenAI API error:", errorMsg);
    throw new Error(`OpenAI API error: ${errorMsg}`);
  }
  // Extract and parse response
  const raw = json?.choices?.[0]?.message?.content ?? "";
  console.log("🔍 [PRACTICE] Raw response length:", raw.length);
  if (!raw || typeof raw !== "string" || !raw.trim()) {
    console.error("❌ [PRACTICE] Empty response from OpenAI");
    throw new Error("Empty response from OpenAI");
  }
  let parsed;
  try {
    parsed = JSON.parse(raw);
    console.log("✅ [PRACTICE] Successfully parsed JSON");
  } catch (e) {
    console.error("❌ [PRACTICE] Failed to parse response:", e);
    throw new Error(`Failed to parse OpenAI response: ${e.message}`);
  }
  // Validate structure
  if (!parsed.flashcards || !Array.isArray(parsed.flashcards)) {
    throw new Error("Invalid response: missing or invalid flashcards array");
  }
  if (!parsed.quiz || !parsed.quiz.questions || !Array.isArray(parsed.quiz.questions)) {
    throw new Error("Invalid response: missing or invalid quiz questions array");
  }
  console.log("📊 [PRACTICE] Generated:", parsed.flashcards.length, "flashcards,", parsed.quiz.questions.length, "quiz questions");

  // Calculate cost (OpenAI doesn't return cost, estimate from tokens)
  const usage = json?.usage;
  let estimatedCost = 0;
  if (userId && usage) {
    try {
      // OpenAI pricing for gpt-5-nano: $0.05/M input, $0.40/M output
      const inputTokens = usage.prompt_tokens || 0;
      const outputTokens = usage.completion_tokens || 0;
      estimatedCost = (inputTokens / 1000000) * 0.05 + (outputTokens / 1000000) * 0.40;

      await logCost({
        userId,
        eventType: 'practice_generation',
        sourceType: hasImages ? 'photo' : 'text',
        provider: 'openai',
        model: MODEL,
        costDollars: estimatedCost,
        tokenUsage: {
          prompt_tokens: inputTokens,
          completion_tokens: outputTokens,
          total_tokens: usage.total_tokens || (inputTokens + outputTokens)
        },
        metadata: {
          source_id: sourceId,
          flashcard_count: parsed.flashcards.length,
          quiz_count: parsed.quiz.questions.length,
          images_count: hasImages ? images.length : 0
        }
      });
      console.log('[PRACTICE] Cost logged successfully');
    } catch (error) {
      console.error('[PRACTICE] Failed to log cost:', error);
    }
  }

  return { data: parsed, cost: estimatedCost };
}
// ---------- Storage Helper ----------
async function uploadToStorage(supabaseClient, userId, sourceId, data, type) {
  const path = `${userId}/practice/${sourceId}/${type}.json`;
  const jsonContent = JSON.stringify(data, null, 2);
  console.log(`📤 [STORAGE] Uploading ${type} to:`, path);
  const { error } = await supabaseClient.storage.from('alma-uploads').upload(path, jsonContent, {
    contentType: 'application/json',
    upsert: true
  });
  if (error) {
    console.error(`❌ [STORAGE] Failed to upload ${type}:`, error);
    throw new Error(`Failed to upload ${type}: ${error.message}`);
  }
  console.log(`✅ [STORAGE] Uploaded ${type} successfully`);
  return path;
}
// ---------- HTTP Handler ----------
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") return cors("{}");

  // Create service role client for credit operations
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !supabaseServiceKey) {
    return cors(JSON.stringify({ error: "Server configuration error" }), 500);
  }
  const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);

  try {
    const { content, sourceId, flashcardCount = 15, quizCount = 10, images = [] } = await req.json();
    // Validate input - content can be empty for photo sources with images
    const hasImages = Array.isArray(images) && images.length > 0;
    if (!hasImages && (!content || typeof content !== "string" || content.trim().length < 50)) {
      return cors(JSON.stringify({
        error: "Content too short (minimum 50 characters) or no images provided"
      }), 400);
    }
    if (!sourceId) {
      return cors(JSON.stringify({
        error: "sourceId is required"
      }), 400);
    }
    // sourceId becomes part of a storage path: allow only id-like characters (no "/" or "..")
    if (typeof sourceId !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(sourceId)) {
      return cors(JSON.stringify({
        error: "Invalid sourceId"
      }), 400);
    }
    // Clamp counts to valid ranges
    const fc = clampCount(flashcardCount, 5, 30, 15);
    const qc = clampCount(quizCount, 5, 20, 10);
    console.log(`🎯 [PRACTICE] Generating practice for source: ${sourceId}`);
    console.log(`📊 [PRACTICE] Counts: ${fc} flashcards, ${qc} quiz questions`);
    if (Array.isArray(images) && images.length > 0) {
      console.log(`🖼️ [PRACTICE] Received ${images.length} image(s)`);
    }

    // Acting user: verified JWT only (this function is never called internally)
    const userId = await getVerifiedUserId(req);
    if (!userId) {
      return cors(JSON.stringify({
        error: "Authentication failed"
      }), 401);
    }
    // User-scoped client (RLS applies) for the caller's own storage and source row
    const supabaseClient = createClient(supabaseUrl, Deno.env.get('SUPABASE_ANON_KEY') ?? '', {
      global: {
        headers: {
          Authorization: req.headers.get('Authorization') ?? ''
        }
      }
    });

    // Check credits BEFORE processing
    const { data: creditCheck, error: creditCheckError } = await supabaseAdmin
      .rpc('check_min_credits', { p_user_id: userId, p_minimum: 10 });

    if (creditCheckError) {
      console.error('[PRACTICE] Credit check failed:', creditCheckError);
      return cors(JSON.stringify({ error: "Failed to check credit balance" }), 500);
    }

    if (!creditCheck.has_credits) {
      return cors(JSON.stringify({
        error: "insufficient_credits",
        message: "You need at least 10 credits to generate practice questions. Watch an ad to earn more credits.",
        balance: creditCheck.balance
      }), 402);
    }

    // Generate practice content
    const { data: generated, cost } = await generatePractice(content, fc, qc, images, userId, sourceId);

    // Deduct credits AFTER processing
    if (cost > 0) {
      const { data: deductResult, error: deductError } = await supabaseAdmin
        .rpc('deduct_credits_internal', {
          p_user_id: userId,
          p_cost_dollars: cost,
          p_action_type: 'practice'
        });

      if (deductError || !deductResult?.success) {
        console.error('[PRACTICE] Failed to deduct credits:', deductError);
        return cors(JSON.stringify({ error: "Failed to process credit deduction" }), 500);
      }

      console.log('[PRACTICE] Credits deducted, new balance:', deductResult.new_balance);
    }

    // Prepare data with metadata
    const timestamp = new Date().toISOString();
    const flashcardsData = {
      sourceId,
      version: 1,
      generated_at: timestamp,
      total_count: generated.flashcards.length,
      items: generated.flashcards
    };
    const quizData = {
      sourceId,
      version: 1,
      generated_at: timestamp,
      total_count: generated.quiz.questions.length,
      title: generated.quiz.title,
      questions: generated.quiz.questions
    };
    // Upload to storage
    const flashcardsPath = await uploadToStorage(supabaseClient, userId, sourceId, flashcardsData, 'flashcards');
    const quizPath = await uploadToStorage(supabaseClient, userId, sourceId, quizData, 'quiz');
    // Update database with file paths
    const { error: updateError } = await supabaseClient.from('sources').update({
      flashcards_file: flashcardsPath,
      quiz_file: quizPath
    }).eq('id', sourceId).eq('user_id', userId);
    if (updateError) {
      console.error("⚠️ [DB] Failed to update source with file paths:", updateError);
    // Don't fail the request - files are uploaded successfully
    } else {
      console.log("✅ [DB] Updated source with practice file paths");
    }
    // Return response with success flag
    const response = {
      success: true,
      flashcards: flashcardsData,
      quiz: quizData,
      flashcardsFile: flashcardsPath,
      quizFile: quizPath
    };
    console.log("✅ [PRACTICE] Generation complete");
    return cors(JSON.stringify(response));
  } catch (e) {
    console.error("💥 [PRACTICE] Error:", e?.message || String(e));
    return cors(JSON.stringify({
      error: `Practice generation failed: ${String(e)}`
    }), 400);
  }
});
