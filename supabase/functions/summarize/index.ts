import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { getVerifiedUserId } from '../_shared/auth.ts';
const cors = (body, status = 200)=>new Response(body, {
    status,
    headers: {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "authorization, content-type"
    }
  });
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") return cors("{}");
  // Require a verified session JWT (no anonymous use of the paid LLM key)
  const userId = await getVerifiedUserId(req);
  if (!userId) {
    return cors(JSON.stringify({ error: "User authentication required" }), 401);
  }
  try {
    const { text, level = 1 } = await req.json();
    const response = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${Deno.env.get("OPENAI_API_KEY")}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-5-nano-2025-08-07",
        messages: [
          {
            role: "system",
            content: `Create a structured outline for the given text. Return ${3 + level} main points. Each point should 
  be:
            - A clear, concise summary (max 140 chars)
            - Have potential for sub-points if the content is rich enough
            
            Respond with JSON in this format:
            {
              "nodes": [
                {
                  "path": "1",
                  "text": "Main point summary",
                  "hasChildren": true/false
                }
              ]
            }`
          },
          {
            role: "user",
            content: `Analyze this text and create an outline:\n\n${text.slice(0, 4000)}`
          }
        ],
        temperature: 0.3,
        max_tokens: 800
      })
    });
    const result = await response.json();
    if (result.error) {
      throw new Error(result.error.message);
    }
    const content = result.choices[0].message.content;
    const parsed = JSON.parse(content);
    return cors(JSON.stringify(parsed));
  } catch (e) {
    console.error("Summarize error:", e);
    return cors(JSON.stringify({
      error: String(e)
    }), 400);
  }
});
