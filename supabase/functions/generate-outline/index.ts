// supabase/functions/generate-outline-openrouter/index.ts
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { logCost, extractOpenRouterCost } from '../_shared/cost-tracker.ts';
import { resolveCaller } from '../_shared/auth.ts';
// OpenRouter model - use openai/gpt-5-nano or any compatible model
const MODEL = Deno.env.get("OPENROUTER_MODEL") ?? "openai/gpt-5-nano";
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
function clampDepth(d) {
  const n = Math.floor(Number(d) || 1);
  return Math.max(1, Math.min(5, n));
}
function normalizePaths(nodes) {
  return nodes.map((n, i)=>{
    // Preserve hierarchical structure - keep bullets as objects with text and children
    let processedBullets = [];
    let allChildren = [];
    if (Array.isArray(n?.bullets)) {
      n.bullets.forEach((bullet)=>{
        if (typeof bullet === 'string') {
          // Handle legacy string format
          processedBullets.push(bullet);
        } else if (bullet && typeof bullet === 'object' && bullet.text) {
          // Keep hierarchical format: preserve bullet as object with text and children
          processedBullets.push({
            text: bullet.text,
            children: Array.isArray(bullet.children) ? bullet.children : []
          });
          // Also collect children for backwards compatibility
          if (Array.isArray(bullet.children)) {
            bullet.children.forEach((child)=>{
              allChildren.push({
                text: child
              });
            });
          }
        }
      });
    }
    return {
      path: String(i + 1),
      title: String(n?.title ?? `Topic ${i + 1}`),
      bullets: processedBullets,
      hasChildren: Boolean(n?.hasChildren),
      children: allChildren // Keep for backward compatibility
    };
  });
}
function enforceHasChildren(nodes, depth) {
  const n = nodes.length;
  const out = [
    ...nodes
  ];
  switch(depth){
    case 1:
      // Minimal: no children needed
      for(let i = 0; i < n; i++)out[i].hasChildren = false;
      break;
    case 2:
      // Basic: 2-3 sections have children
      {
        let set = 0;
        for(let i = 0; i < n && set < 3; i++){
          if (i % 2 === 0) {
            out[i].hasChildren = true;
            set++;
          }
        }
      }
      break;
    case 3:
      // Moderate: half have children
      {
        const target = Math.ceil(n / 2);
        for(let i = 0; i < n && i < target; i++){
          out[i].hasChildren = true;
        }
      }
      break;
    case 4:
      // Detailed: most have children
      for(let i = 0; i < n - 1; i++){
        out[i].hasChildren = true;
      }
      break;
    case 5:
      // Extensive: all have children
      for(let i = 0; i < n; i++){
        out[i].hasChildren = true;
      }
      break;
  }
  return out;
}
// ---------- Depth-specific Schemas ----------
function schemaD1() {
  return {
    name: "BulletSummary_d1",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "nodes"
      ],
      properties: {
        nodes: {
          type: "array",
          minItems: 4,
          maxItems: 6,
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "path",
              "title",
              "bullets",
              "hasChildren"
            ],
            properties: {
              path: {
                type: "string"
              },
              title: {
                type: "string",
                maxLength: 30,
                description: "Short, clear topic title"
              },
              bullets: {
                type: "array",
                minItems: 1,
                maxItems: 2,
                items: {
                  type: "string",
                  maxLength: 120,
                  description: "Concise bullet point"
                }
              },
              hasChildren: {
                type: "boolean",
                const: false
              }
            }
          }
        }
      }
    }
  };
}
function schemaD2() {
  return {
    name: "BulletSummary_d2",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "nodes"
      ],
      properties: {
        nodes: {
          type: "array",
          minItems: 4,
          maxItems: 6,
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "path",
              "title",
              "bullets",
              "hasChildren"
            ],
            properties: {
              path: {
                type: "string"
              },
              title: {
                type: "string",
                maxLength: 30
              },
              bullets: {
                type: "array",
                minItems: 2,
                maxItems: 3,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: [
                    "text",
                    "children"
                  ],
                  properties: {
                    text: {
                      type: "string",
                      maxLength: 120
                    },
                    children: {
                      type: "array",
                      minItems: 0,
                      maxItems: 2,
                      items: {
                        type: "string",
                        maxLength: 80
                      }
                    }
                  }
                }
              },
              hasChildren: {
                type: "boolean"
              }
            }
          }
        }
      }
    }
  };
}
function schemaD3() {
  return {
    name: "BulletSummary_d3",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "nodes"
      ],
      properties: {
        nodes: {
          type: "array",
          minItems: 4,
          maxItems: 6,
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "path",
              "title",
              "bullets",
              "hasChildren"
            ],
            properties: {
              path: {
                type: "string"
              },
              title: {
                type: "string",
                maxLength: 35
              },
              bullets: {
                type: "array",
                minItems: 3,
                maxItems: 4,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: [
                    "text",
                    "children"
                  ],
                  properties: {
                    text: {
                      type: "string",
                      maxLength: 150
                    },
                    children: {
                      type: "array",
                      minItems: 0,
                      maxItems: 2,
                      items: {
                        type: "string",
                        maxLength: 100
                      }
                    }
                  }
                }
              },
              hasChildren: {
                type: "boolean"
              }
            }
          }
        }
      }
    }
  };
}
function schemaD4() {
  return {
    name: "BulletSummary_d4",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "nodes"
      ],
      properties: {
        nodes: {
          type: "array",
          minItems: 4,
          maxItems: 6,
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "path",
              "title",
              "bullets",
              "hasChildren"
            ],
            properties: {
              path: {
                type: "string"
              },
              title: {
                type: "string",
                maxLength: 40
              },
              bullets: {
                type: "array",
                minItems: 3,
                maxItems: 4,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: [
                    "text",
                    "children"
                  ],
                  properties: {
                    text: {
                      type: "string",
                      maxLength: 180
                    },
                    children: {
                      type: "array",
                      minItems: 0,
                      maxItems: 3,
                      items: {
                        type: "string",
                        maxLength: 120
                      }
                    }
                  }
                }
              },
              hasChildren: {
                type: "boolean"
              }
            }
          }
        }
      }
    }
  };
}
function schemaD5() {
  return {
    name: "BulletSummary_d5",
    strict: true,
    schema: {
      type: "object",
      additionalProperties: false,
      required: [
        "nodes"
      ],
      properties: {
        nodes: {
          type: "array",
          minItems: 4,
          maxItems: 6,
          items: {
            type: "object",
            additionalProperties: false,
            required: [
              "path",
              "title",
              "bullets",
              "hasChildren"
            ],
            properties: {
              path: {
                type: "string"
              },
              title: {
                type: "string",
                maxLength: 45
              },
              bullets: {
                type: "array",
                minItems: 3,
                maxItems: 4,
                items: {
                  type: "object",
                  additionalProperties: false,
                  required: [
                    "text",
                    "children"
                  ],
                  properties: {
                    text: {
                      type: "string",
                      maxLength: 200
                    },
                    children: {
                      type: "array",
                      minItems: 0,
                      maxItems: 4,
                      items: {
                        type: "string",
                        maxLength: 150
                      }
                    }
                  }
                }
              },
              hasChildren: {
                type: "boolean"
              }
            }
          }
        }
      }
    }
  };
}
// ---------- Depth configuration ----------
function depthConfig(depth) {
  const bulletPrompt = (label, bulletCount, subBullets, jsonExample)=>[
      `You create educational bullet-point summaries. Respond with JSON only.`,
      `Depth: ${label}`,
      ``,
      `Required JSON format:`,
      jsonExample,
      ``,
      `Instructions:`,
      `- Create 4-6 main sections with clear, short titles (max 3-4 words)`,
      `- Each section has ${bulletCount} bullet points`,
      `- For deeper levels, each bullet point can have its own sub-points in a "children" array`,
      `- Main bullets should be topic headers (like "Photovoltaic Systems:")`,
      `- Sub-points should be specific facts under that topic`,
      `- Create natural hierarchy: Section > Topic > Sub-points`,
      subBullets,
      `- Use simple numeric paths ("1", "2", ...)`,
      `- Return only the JSON object matching the required format`,
      ``,
      `Good hierarchical structure:`,
      `Topic: "Solar Technology"`,
      `Bullet: "Photovoltaic Systems:" with children: ["Silicon semiconductors...", "Arrays connect..."]`,
      `Bullet: "Solar Thermal:" with children: ["CSP uses mirrors...", "Produces steam..."]`,
      ``,
      `Bad flat structure:`,
      `All points at same level without natural grouping`
    ].filter(Boolean).join("\n");
  switch(depth){
    case 1:
      return {
        label: "Minimal",
        verbosityHint: "minimal",
        devMessage: bulletPrompt("Minimal (High-level overview)", "1-2", "", `{\n  "nodes": [\n    {\n      "path": "1",\n      "title": "Section Title",\n      "bullets": ["Bullet point 1", "Bullet point 2"],\n      "hasChildren": false\n    }\n  ]\n}`),
        schema: schemaD1(),
        maxCompletionTokens: 600
      };
    case 2:
      return {
        label: "Basic",
        verbosityHint: "low",
        devMessage: bulletPrompt("Basic (Key concepts)", "2-3", "- Some sections may have 1-2 sub-bullets for clarification"),
        schema: schemaD2(),
        maxCompletionTokens: 800
      };
    case 3:
      return {
        label: "Moderate",
        verbosityHint: "medium",
        devMessage: bulletPrompt("Moderate (Balanced detail)", "3-4", "- Half the sections should have 2-3 sub-bullets with examples"),
        schema: schemaD3(),
        maxCompletionTokens: 1000
      };
    case 4:
      return {
        label: "Detailed",
        verbosityHint: "high",
        devMessage: bulletPrompt("Detailed (Comprehensive)", "4-5", "- Most sections have 3-4 sub-bullets with specifics"),
        schema: schemaD4(),
        maxCompletionTokens: 1200
      };
    case 5:
    default:
      return {
        label: "Extensive",
        verbosityHint: "comprehensive",
        devMessage: bulletPrompt("Extensive (In-depth)", "3-4 main topics", "- Each topic should have 2-4 sub-points directly under it - ALWAYS include 'children' field (empty array [] if no sub-points)", `{\n  "nodes": [\n    {\n      "path": "1",\n      "title": "Solar Technology",\n      "bullets": [\n        {\n          "text": "Photovoltaic Systems:",\n          "children": [\n            "Silicon semiconductors release electrons when hit by photons",\n            "Arrays connect to grid or storage systems"\n          ]\n        },\n        {\n          "text": "Solar Thermal Systems:",\n          "children": [\n            "Concentrated Solar Power uses mirrors to heat receiver",\n            "Produces steam to drive turbines for electricity"\n          ]\n        },\n        {\n          "text": "Basic Concepts:",\n          "children": []\n        }\n      ],\n      "hasChildren": true\n    }\n  ]\n}`),
        schema: schemaD5(),
        maxCompletionTokens: 1500
      };
  }
}
// ---------- OpenRouter call helper ----------
function formatImageContent(images = []) {
  if (!Array.isArray(images) || images.length === 0) return [];
  return images.map((img)=>({
      type: "image_url",
      image_url: {
        url: `data:${img.mimeType};base64,${img.base64}`
      }
    }));
}
async function callOpenRouter(body) {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${Deno.env.get("OPENROUTER_API_KEY")}`,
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
async function runOutline(content, depth, images = [], userId, sourceId) {
  const cfg = depthConfig(depth);
  const hasImages = Array.isArray(images) && images.length > 0;
  if (hasImages) {
    console.log(`[OUTLINE] Including ${images.length} image(s) in request`);
  }
  const userContent = hasImages ? [
    {
      type: "text",
      text: `Create a bullet-point summary at depth ${depth}.\n\n` + `Format each section with a title and bullet points.\n\n` + `Content:\n${content.slice(0, 12000)}`
    },
    ...formatImageContent(images)
  ] : `Create a bullet-point summary at depth ${depth}.\n\n` + `Format each section with a title and bullet points.\n\n` + `Content:\n${content.slice(0, 12000)}`;
  const messages = [
    {
      role: "system",
      content: cfg.devMessage
    },
    {
      role: "user",
      content: userContent
    }
  ];
  let baseBody = {
    model: MODEL,
    messages,
    max_tokens: cfg.maxCompletionTokens,
    usage: { include: true }, // Enable cost tracking
    response_format: {
      type: "json_schema",
      json_schema: cfg.schema
    },
    // Ensure JSON Schema enforcement on supported models
    structured_outputs: true,
    // Provider routing to require parameters be honored and avoid fallback models without structured support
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
  let { json } = await callOpenRouter(baseBody);
  // Check for API errors - no fallbacks, fail fast
  if (json?.error) {
    const errorMsg = json.error.message || String(json.error);
    console.error("❌ [OUTLINE] OpenRouter API error:", errorMsg);
    throw new Error(`OpenRouter API error: ${errorMsg}`);
  }
  // Extract & parse response
  // Debug response structure to handle provider differences
  try {
    console.log("🔍 [OUTLINE] Response keys:", json ? Object.keys(json) : []);
    console.log("🔍 [OUTLINE] Choices length:", Array.isArray(json?.choices) ? json.choices.length : "n/a");
    console.log("🔍 [OUTLINE] First choice keys:", json?.choices?.[0] ? Object.keys(json.choices[0]) : []);
    console.log("🔍 [OUTLINE] Message keys:", json?.choices?.[0]?.message ? Object.keys(json.choices[0].message) : []);
  } catch  {}
  try {
    const choice = json?.choices?.[0];
    const msg = choice?.message;
    if (msg?.refusal) {
      console.warn("⚠️ [OUTLINE] Model refusal detected:", msg.refusal);
    }
    if (typeof msg?.content === "string") {
      console.log("📝 [OUTLINE] message.content (first 400):", msg.content.slice(0, 400));
    }
  } catch  {}
  let rawAny = json?.choices?.[0]?.message?.content ?? json?.choices?.[0]?.message?.parsed ?? json?.choices?.[0]?.message?.tool_calls?.[0]?.function?.arguments ?? json?.output_text ?? null;
  // Some providers return content as an array of segments
  if (Array.isArray(rawAny)) {
    rawAny = rawAny.map((p)=>typeof p === "string" ? p : p?.text ?? p?.content ?? "").join("");
  }
  const raw = typeof rawAny === "string" ? rawAny : rawAny != null ? JSON.stringify(rawAny) : "";
  console.log("🔍 [OUTLINE] Raw OpenRouter response:", raw.substring(0, 500));
  let parsed = null;
  if (typeof raw === "string" && raw.trim()) {
    try {
      parsed = JSON.parse(raw);
      console.log("✅ [OUTLINE] Successfully parsed JSON");
    } catch (e1) {
      console.log("⚠️ [OUTLINE] First parse failed, trying regex extraction");
      const m = raw.match(/\{[\s\S]*\}$/);
      if (m) {
        try {
          parsed = JSON.parse(m[0]);
          console.log("✅ [OUTLINE] Regex extraction successful");
        } catch (e2) {
          console.error("❌ [OUTLINE] Both parse attempts failed:", e2);
          throw new Error(`Failed to parse OpenRouter response as JSON: ${e2.message}`);
        }
      } else {
        console.error("❌ [OUTLINE] No JSON object found in response");
        throw new Error("No valid JSON object found in OpenRouter response");
      }
    }
  } else {
    const m = json?.choices?.[0]?.message;
    console.error("❌ [OUTLINE] Empty or invalid response from OpenRouter", {
      refusal: m?.refusal,
      finish_reason: json?.choices?.[0]?.finish_reason,
      native_finish_reason: json?.choices?.[0]?.native_finish_reason
    });
    throw new Error("Empty or invalid response from OpenRouter (possible unsupported structured outputs on selected model or refusal)");
  }
  // Log what we parsed
  console.log("📊 [OUTLINE] Parsed structure keys:", Object.keys(parsed));
  if (parsed.nodes) {
    console.log("📊 [OUTLINE] Found 'nodes' array with", parsed.nodes.length, "items");
  } else {
    console.error("❌ [OUTLINE] Expected 'nodes' array but got:", Object.keys(parsed));
    throw new Error(`Invalid response structure: expected 'nodes' array but got ${Object.keys(parsed).join(', ')}`);
  }
  // Process the nodes directly (no alternative formats)
  const processedNodes = parsed.nodes;
  console.log("📊 [OUTLINE] Processing", processedNodes.length, "nodes");
  // Validate that we have valid nodes
  if (!Array.isArray(processedNodes) || processedNodes.length === 0) {
    console.error("❌ [OUTLINE] Invalid nodes array:", processedNodes);
    throw new Error("Invalid or empty nodes array in response");
  }
  // Validate each node has required fields
  for(let i = 0; i < processedNodes.length; i++){
    const node = processedNodes[i];
    if (!node.title || !Array.isArray(node.bullets)) {
      console.error(`❌ [OUTLINE] Invalid node ${i}:`, node);
      throw new Error(`Node ${i} missing required fields (title, bullets)`);
    }
  }
  console.log("✅ [OUTLINE] All nodes validated successfully");
  const normalized = normalizePaths(processedNodes).slice(0, 6);
  console.log("📊 [OUTLINE] Normalized", normalized.length, "nodes");

  // Extract cost from OpenRouter response and log to database
  const { cost, tokenUsage } = extractOpenRouterCost(json);
  if (userId && cost > 0) {
    try {
      await logCost({
        userId,
        eventType: 'outline_generation',
        sourceType: hasImages ? 'photo' : 'text',
        provider: 'openrouter',
        model: MODEL,
        costDollars: cost,
        tokenUsage,
        metadata: {
          source_id: sourceId,
          depth,
          nodes_count: normalized.length,
          images_count: hasImages ? images.length : 0
        }
      });
      console.log('[OUTLINE] Cost logged successfully');
    } catch (error) {
      console.error('[OUTLINE] Failed to log cost:', error);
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
            p_action_type: 'outline'
          }
        );

        if (deductError) {
          console.error('[GENERATE-OUTLINE] Failed to deduct credits:', deductError);
        } else if (deductResult?.success) {
          console.log('[GENERATE-OUTLINE] Credits deducted successfully, new balance:', deductResult.new_balance);
        }
      }
    }
  }

  return enforceHasChildren(normalized, depth);
}
// ---------- HTTP Handler ----------
Deno.serve(async (req)=>{
  if (req.method === "OPTIONS") return cors("{}");
  try {
    const { content, depth = 1, sourceId, verbosity, images = [], userId: bodyUserId } = await req.json();
    // Validate input - content can be empty for photo sources with images
    const hasImages = Array.isArray(images) && images.length > 0;
    if (!hasImages && (typeof content !== "string" || content.trim().length < 20)) {
      return cors(JSON.stringify({
        error: "Content too short (min ~20 chars) or no images provided"
      }), 400);
    }
    if (Array.isArray(images) && images.length > 0) {
      console.log(`[OUTLINE] Received ${images.length} image(s)`);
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
          console.error('[GENERATE-OUTLINE] Credit check failed:', creditCheckError);
          return cors(JSON.stringify({ error: 'Failed to check credit balance' }), 500);
        }

        if (!creditCheck.has_credits) {
          return cors(JSON.stringify({
            error: 'insufficient_credits',
            message: 'You need at least 10 credits to generate an outline. Watch an ad to earn more credits.',
            balance: creditCheck.balance
          }), 402);
        }
      }
    }

    const d = clampDepth(depth);
    const nodes = await runOutline(content, d, images, userId, sourceId);
    const finalResponse = {
      nodes,
      sourceId,
      depth: d,
      verbosityHint: depthConfig(d).verbosityHint
    };
    return cors(JSON.stringify(finalResponse));
  } catch (e) {
    console.error("💥 [GENERATE-OUTLINE] Error:", e?.message || String(e));
    return cors(JSON.stringify({
      error: `Outline generation failed: ${String(e)}`
    }), 400);
  }
});
