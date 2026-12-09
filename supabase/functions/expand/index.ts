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
// Detect expansion level based on path depth
function getExpansionLevel(path) {
  const depth = path.split('.').length;
  if (depth === 1) return 'main'; // "1" - main point
  if (depth === 2) return 'bullet'; // "1.1" - bullet
  return 'subbullet'; // "1.1.1" - sub-bullet
}
// Generate expansion prompt based on level
function getExpansionPrompt(level, path) {
  switch(level){
    case 'main':
      return `You are expanding a main outline point into structured bullet points with sub-points.

Given a main point and the full document, create 3-4 detailed bullet points that:
- Are topic headers/categories related to the main point
- Each bullet has 2-3 specific sub-points from the document
- Use hierarchical structure with bullets containing children

Respond ONLY with valid JSON in this exact format:
{
  "children": [
    {
      "path": "${path}.1",
      "text": "First topic bullet:",
      "bullets": [
        {
          "text": "First topic bullet:",
          "children": [
            "Specific detail from document",
            "Another specific detail"
          ]
        }
      ],
      "hasChildren": true
    }
  ]
}`;
    case 'bullet':
      return `You are expanding a bullet point into detailed sub-points.

Given a bullet point and the full document, create 3-5 detailed sub-points that:
- Are specific facts, examples, or details from the document
- Directly support and expand the bullet point
- Are concrete and informative (max 120 chars each)

Respond ONLY with valid JSON in this exact format:
{
  "children": [
    {
      "path": "${path}.1",
      "text": "First detailed sub-point from document",
      "hasChildren": false
    },
    {
      "path": "${path}.2",
      "text": "Second detailed sub-point from document", 
      "hasChildren": false
    }
  ]
}`;
    case 'subbullet':
      return `You are expanding a sub-bullet into very specific details.

Given a sub-bullet and the full document, create 2-3 very specific details that:
- Are precise facts, quotes, or examples from the document
- Provide concrete evidence or elaboration
- Are highly specific (max 100 chars each)

Respond ONLY with valid JSON in this exact format:
{
  "children": [
    {
      "path": "${path}.1", 
      "text": "Very specific detail or example",
      "hasChildren": false
    },
    {
      "path": "${path}.2",
      "text": "Another precise fact from document",
      "hasChildren": false
    }
  ]
}`;
  }
}
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") return cors("{}");
  // Require a verified session JWT (no anonymous use of the paid LLM key)
  const userId = await getVerifiedUserId(req);
  if (!userId) {
    return cors(JSON.stringify({ error: "User authentication required" }), 401);
  }
  try {
    const { text, path, parentContent } = await req.json();
    if (!text || !parentContent || !path) {
      throw new Error("Missing required parameters: text, path, and parentContent");
    }
    const level = getExpansionLevel(path);
    const systemPrompt = getExpansionPrompt(level, path);
    console.log(`🔍 [EXPAND] Expanding ${level} level at path: ${path}`);
    const prompt = `${systemPrompt}

${level === 'main' ? 'Main point' : level === 'bullet' ? 'Bullet point' : 'Sub-bullet'} to expand: "${parentContent}"

Full document content:
${text.slice(0, 8000)}

Create detailed ${level === 'main' ? 'bullet points with sub-points' : level === 'bullet' ? 'sub-points' : 'specific details'} that expand on "${parentContent}" using specific information from the document.`;
    const response = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${Deno.env.get("OPENAI_API_KEY")}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        model: "gpt-5-nano-2025-08-07",
        prompt: prompt,
        temperature: 0.3,
        max_tokens: level === 'main' ? 1200 : level === 'bullet' ? 800 : 600
      })
    });
    const result = await response.json();
    if (result.error) {
      throw new Error(`OpenAI API error: ${result.error.message}`);
    }
    if (!result.content) {
      throw new Error("No content in OpenAI API response");
    }
    const content = result.content;
    // Clean up the response to ensure it's valid JSON
    const cleanContent = content.replace(/```json\n?/, '').replace(/```\n?/, '').trim();
    let parsed;
    try {
      parsed = JSON.parse(cleanContent);
    } catch (parseError) {
      console.error("JSON parse error:", parseError, "Content:", cleanContent);
      throw new Error("Failed to parse AI response as JSON");
    }
    if (!parsed.children || !Array.isArray(parsed.children)) {
      throw new Error("Invalid response format from AI");
    }
    // Validate and structure the children based on level
    const validatedChildren = parsed.children.map((child, index)=>{
      const basePath = `${path}.${index + 1}`;
      if (level === 'main') {
        // Main point expansion should return structured bullets
        return {
          path: basePath,
          text: typeof child.text === 'string' ? child.text : `Topic ${index + 1}`,
          bullets: child.bullets || [],
          hasChildren: true
        };
      } else {
        // Bullet and sub-bullet expansions return simple nodes
        return {
          path: basePath,
          text: typeof child.text === 'string' ? child.text.length > (level === 'bullet' ? 120 : 100) ? child.text.slice(0, level === 'bullet' ? 117 : 97) + "..." : child.text : `${level === 'bullet' ? 'Detail' : 'Specific'} ${index + 1}`,
          hasChildren: false
        };
      }
    });
    console.log(`✅ [EXPAND] Successfully expanded ${level} with ${validatedChildren.length} children`);
    return cors(JSON.stringify({
      children: validatedChildren,
      level: level
    }));
  } catch (e) {
    console.error("💥 [EXPAND] Error:", e);
    return cors(JSON.stringify({
      error: `Expand failed: ${String(e)}`
    }), 400);
  }
});
