import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { logCost, extractOpenRouterCost } from '../_shared/cost-tracker.ts';
import { resolveCaller } from '../_shared/auth.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';
import { marked } from "npm:marked@11.1.1";
import katex from "npm:katex@0.16.25";
import markedKatex from "npm:marked-katex-extension@5.1.5";
const MODEL = Deno.env.get("OPENROUTER_MODEL") ?? "openai/gpt-5-nano";
// CORS headers for browser requests
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type"
};
// Depth configurations for notes generation
const DEPTH_CONFIGS = {
  1: {
    name: "Brief",
    description: "Concise reference notes with key concepts and formulas. This should be under 400 words.",
    maxSections: 2,
    maxCompletionTokens: 1500,
    detailLevel: "brief",
    reasoningEffort: "minimal"
  },
  2: {
    name: "Standard",
    description: "Balanced notes with explanations and examples. This should be under 550 words.",
    maxSections: 3,
    maxCompletionTokens: 2000,
    detailLevel: "standard",
    reasoningEffort: "minimal"
  },
  3: {
    name: "Detailed",
    description: "Comprehensive study notes with detailed explanations. This should be under 850 words.",
    maxSections: 4,
    maxCompletionTokens: 3000,
    detailLevel: "detailed",
    reasoningEffort: "low"
  },
  4: {
    name: "Comprehensive",
    description: "Extensive curriculum-style notes with examples and applications. This should be under 1,100 words.",
    maxSections: 5,
    maxCompletionTokens: 3800,
    detailLevel: "comprehensive",
    reasoningEffort: "low"
  }
};
// Generate the system and user prompts based on depth
function getNotesPrompt(content, depth) {
  const config = DEPTH_CONFIGS[depth] || DEPTH_CONFIGS[1];

  // Diagram types - randomized to avoid positional bias
  const diagramTypes = [
    'timeline (chronological events, historical progressions)',
    'quadrantChart (2D categorization, comparing trade-offs)',
    'pie (distributions, proportions, percentages)',
    'xychart (numerical data, trends, scatter plots)',
    'mindmap (hierarchies, topic breakdowns, concept maps)',
    'sankey (flow allocations, resource distribution)',
    'flowchart (decision trees, workflows, conditional processes)',
    'sequenceDiagram (interactions, API calls, communication)',
    'stateDiagram (state transitions, FSM)',
    'journey (user journeys, experience flows)',
    'graph (general node relationships)',
    'block (block diagrams)'
  ];

  // Shuffle array
  const shuffled = diagramTypes.sort(() => Math.random() - 0.5);
  const diagramText = shuffled.map(d => `  - ${d}`).join('\n');

  const systemPromptLines = [
    "You are an expert educational-content generator creating notes rendered with KaTeX. This is not a conversation.",
    "",
    "**Task**",
    `Produce ${config.name.toLowerCase()} study notes in Markdown. Return only the notes.`,
    "",
    "- LaTeX (KaTeX): **Always wrap ALL math in $...$ or $$...$$**. Variables (x, r, θ), expressions (x^2), formulas, operators - ALL need delimiters. Example: 'integrand $e^{-10(x^2 + y^2)}$' NOT 'integrand e^{-10(x^2 + y^2)}'. Plain numbers (100) and currency don't need wrapping.",
    "- Mermaid diagrams: **Select the diagram type that best visualizes the specific content.** Wrap in triple backticks with ```mermaid ```. Common types:",
    diagramText,
    "  **IMPORTANT for Mermaid**: Use ONLY basic ASCII characters (a-z, A-Z, 0-9, spaces, basic punctuation). NO Unicode symbols (→, ↔, ∂, ≤, etc.). Use text equivalents: '->' not '→', 'to' not '↔', 'd/dx' not '∂'. No HTML; avoid underscores in IDs. **CRITICAL: Avoid parentheses (), brackets {}, and slashes / in node labels** - use simple text instead (e.g., 'Transform xy' instead of mathematical formulas).",
    "- **Tables (Markdown)**: Use tables liberally for comparisons, lists, timelines, feature matrices, pros/cons, key facts, or any structured data. Tables make information scannable and organized.",
    "",
    "**Structure & clarity**",
    "1. Use ## section headings and ### subsections.",
    "2. Use - bullets with sub-bullets for hierarchy.",
    "3. **Use Markdown tables** to organize structured information (comparisons, lists, data, timelines).",
    "4. Use diagrams to illustrate processes, relationships, or sequences.",
    "",
    "**Content guidelines**",
    "- Prioritize comprehension: definitions, formulas, and quick examples.",
    "- IMPORTANT !!! If the material is school or studies, teach them while making notes. essentially make it very simple to almost be a replacement but also complements the lecture. Make it beginner friendly and intuitive.",
    "- **Balance text with visuals (tables/diagrams)** - tables are particularly useful for organizing multiple related items.",
    "- Use all of the abilities you have with latex, mermaid, and markdown tables to help",
    "- If the source info is incomplete, fill small gaps naturally. Make sure the notes are self-contained and useful for independent study. So understand the content's coverage and concepts before generating notes.",
    "",
    `Detail level: ${config.description}.`,
    "Ensure the notes are self-contained and useful for independent study."
  ];
  const systemPrompt = systemPromptLines.join("\n");
  const userPrompt = `Generate ${config.name.toLowerCase()} study notes from this content:\n\n${content}\n\nReturn only Markdown notes. Use LaTeX for math and Mermaid when a diagram improves clarity. No JSON.`;
  return {
    systemPrompt,
    userPrompt
  };
}
// Characters are built from their code points so this file stays free of
// invisible characters and unicode escape sequences.
const ch = (...codes) => String.fromCharCode(...codes);
// Zero-width space (U+200B), zero-width non-joiner (U+200C), zero-width joiner
// (U+200D), word joiner (U+2060), soft hyphen (U+00AD), line and paragraph
// separators (U+2028, U+2029) and the byte order mark (U+FEFF)
const INVISIBLE_CHARS = new RegExp('[' + ch(0x200B, 0x200C, 0x200D, 0x2060, 0x00AD, 0x2028, 0x2029, 0xFEFF) + ']', 'g');
const CURLY_SINGLE_QUOTES = new RegExp('[' + ch(0x2018, 0x2019) + ']', 'g');
const CURLY_DOUBLE_QUOTES = new RegExp('[' + ch(0x201C, 0x201D) + ']', 'g');
const NON_BREAKING_SPACE = new RegExp(ch(0x00A0), 'g');
const EN_EM_DASHES = new RegExp('[' + ch(0x2013, 0x2014) + ']', 'g');

// Remove invisible characters that break LaTeX rendering
function removeInvisibleCharacters(text) {
  return text.replace(INVISIBLE_CHARS, '');
}

// Fallback: filter to ASCII-safe LaTeX characters only
function filterToAsciiLatex(text) {
  // Keep only ASCII printable characters (32-126) plus newlines and tabs
  // Also preserve common LaTeX/math symbols that are in extended ASCII
  return text.split('').map(char => {
    const code = char.charCodeAt(0);
    // Allow: printable ASCII, newline, tab, and common LaTeX symbols
    if ((code >= 32 && code <= 126) || code === 10 || code === 9) {
      return char;
    }
    // Replace non-ASCII with nothing (remove it)
    return '';
  }).join('');
}

function escapeHtml(text) {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function decodeHtmlEntities(text) {
  if (!text || typeof text !== 'string') return text;

  let out = text;

  // Numeric (decimal) entities
  out = out.replace(/&#(\d+);/g, (_m, d) => {
    try { return String.fromCharCode(parseInt(d, 10)); } catch { return _m; }
  });

  // Numeric (hex) entities - also handle without semicolon
  out = out.replace(/&#x([0-9a-fA-F]+);?/g, (_m, h) => {
    try { return String.fromCharCode(parseInt(h, 16)); } catch { return _m; }
  });

  // Common named entities (order matters - amp must be last to avoid double-decoding)
  out = out
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');

  return out;
}

// Sanitize content inside math delimiters to avoid KaTeX parse errors from curly quotes, dashes, entities
function sanitizeMathSegments(markdown) {
  if (!markdown || typeof markdown !== 'string') return markdown;

  const clean = (s) => {
    return decodeHtmlEntities(removeInvisibleCharacters(s))
      .replace(CURLY_SINGLE_QUOTES, "'")
      .replace(CURLY_DOUBLE_QUOTES, '"')
      .replace(NON_BREAKING_SPACE, ' ')
      .replace(EN_EM_DASHES, '-')
      .replace(/\s+/g, ' ') // collapse whitespace inside math
      .trim();
  };

  // Display math first
  let out = markdown.replace(/\$\$([\s\S]*?)\$\$/g, (_m, inner) => `$$${clean(inner)}$$`);
  // Then inline math
  out = out.replace(/\$([^$\n]+?)\$/g, (_m, inner) => `$${clean(inner)}$`);
  return out;
}

function createMarkedRenderer() {
  const renderer = new marked.Renderer();
  renderer.code = function(code, language) {
    if ((language || '').toLowerCase() === 'mermaid') {
      // Don't escape Mermaid code - it needs raw diagram syntax
      return `<div class="mermaid">${code}</div>\n`;
    }
    // Escape HTML for other code blocks
    const safeCode = escapeHtml(code);
    return `<pre><code class="language-${language || 'plaintext'}">${safeCode}</code></pre>`;
  };
  return renderer;
}

// Store currency amounts in a map during preprocessing
const currencyMap = new Map();
let currencyCounter = 0;

// Preprocess markdown to replace currency with safe placeholders
function preprocessMarkdown(markdown) {
  // Clear the map for each run
  currencyMap.clear();
  currencyCounter = 0;

  // Find all currency patterns: $300, €500, £50, ¥1000, $1K-$2K, etc.
  // Replace them with safe placeholders that won't be interpreted as markdown or LaTeX
  // Using CURRENCYnnn format (no underscores/asterisks that trigger markdown)
  const replaced = markdown.replace(/[$€£¥]\d+(?:[,\.]\d+)*(?:K|M|B)?(?:\s*[-–—]\s*[$€£¥]?\d+(?:K|M|B)?)?/gi, (match) => {
    const placeholder = `CURRENCY${String(currencyCounter).padStart(3, '0')}`;
    currencyMap.set(placeholder, match);
    console.log(`[PREPROCESS] Stored currency: ${match} -> ${placeholder}`);
    currencyCounter++;
    return placeholder;
  });

  if (currencyCounter > 0) {
    console.log(`[PREPROCESS] Replaced ${currencyCounter} currency amounts with placeholders`);
  }

  return replaced;
}

// Restore currency amounts in final HTML
function restoreCurrencyInHTML(html) {
  console.log(`[RESTORE] Starting restoration with ${currencyMap.size} stored placeholders`);

  let restored = html;
  let restoreCount = 0;

  for (const [placeholder, original] of currencyMap.entries()) {
    console.log(`[RESTORE] Looking for placeholder: ${placeholder}`);

    // Check if placeholder exists in HTML (in any form)
    if (restored.includes(placeholder)) {
      console.log(`[RESTORE] Found ${placeholder}, replacing with ${original}`);
      restored = restored.replaceAll(placeholder, original);
      restoreCount++;
    } else {
      // Log a sample of the HTML to see if placeholder might be HTML-encoded
      const sample = restored.substring(0, 2000);
      console.log(`[RESTORE] Placeholder NOT found. HTML sample: ${sample}`);
    }
  }

  console.log(`[RESTORE] Completed - restored ${restoreCount} of ${currencyMap.size} currency amounts`);

  return restored;
}



// Convert common Unicode math characters to LaTeX equivalents
function unicodeMathToLatex(text) {
  if (!text || typeof text !== 'string') return text;

  const unicodeToLatex = {
    // Greek letters
    'α': '\\alpha', 'β': '\\beta', 'γ': '\\gamma', 'δ': '\\delta',
    'ε': '\\epsilon', 'θ': '\\theta', 'λ': '\\lambda', 'μ': '\\mu',
    'π': '\\pi', 'σ': '\\sigma', 'τ': '\\tau', 'φ': '\\phi', 'ω': '\\omega',
    // Math operators
    '∂': '\\partial', '∫': '\\int', '∑': '\\sum', '∏': '\\prod',
    '√': '\\sqrt', '∞': '\\infty', '≈': '\\approx', '≠': '\\neq',
    '≤': '\\leq', '≥': '\\geq', '±': '\\pm', '×': '\\times', '÷': '\\div',
    '∈': '\\in', '∉': '\\notin', '⊂': '\\subset', '⊃': '\\supset',
    // Special characters
    '′': "'", // Prime
    'ˉ': '', // Macron - remove it
    [ch(0x00A0)]: ' ', // Non-breaking space
    [ch(0x2009)]: ' ', // Thin space
    '−': '-', // Minus sign
    '–': '-', '—': '-', // Dashes
  };

  let result = text;
  for (const [unicode, latex] of Object.entries(unicodeToLatex)) {
    result = result.replace(new RegExp(unicode, 'g'), latex);
  }

  return result;
}

// Normalize LaTeX delimiters to marked-katex-extension format
function normalizeLatexDelimiters(markdown) {
  // DON'T preprocess currency yet - it breaks KaTeX parsing
  // We'll do it AFTER rendering instead
  let normalized = markdown;

  // Remove invisible characters from the entire markdown
  normalized = removeInvisibleCharacters(normalized);

  // Replace display math: \[ ... \] -> $$...$$
  normalized = normalized.replace(/\\\[([\s\S]*?)\\\]/g, (_, content)=>`$$${removeInvisibleCharacters(unicodeMathToLatex(content))}$$`);
  // Replace inline math: \( ... \) -> $...$
  normalized = normalized.replace(/\\\(([\s\S]*?)\\\)/g, (_, content)=>`$${removeInvisibleCharacters(unicodeMathToLatex(content))}$`);

  // Clean invisible characters and convert Unicode to LaTeX in all math expressions
  // Display math: $$...$$
  normalized = normalized.replace(/\$\$([\s\S]*?)\$\$/g, (_, content)=>`$$${removeInvisibleCharacters(unicodeMathToLatex(content))}$$`);
  // Inline math: $...$
  normalized = normalized.replace(/\$([^\$]+?)\$/g, (_, content)=>`$${removeInvisibleCharacters(unicodeMathToLatex(content))}$`);

  return normalized;
}
// Clean Mermaid diagrams to ensure ASCII-only characters
async function cleanMermaidDiagrams(markdown) {
  if (!markdown || typeof markdown !== 'string') return markdown;

  // Find all mermaid code blocks
  const mermaidBlockRegex = /```mermaid\n([\s\S]*?)\n```/g;
  const matches = [...markdown.matchAll(mermaidBlockRegex)];

  if (matches.length === 0) {
    return markdown;
  }

  console.log(`[Mermaid] Found ${matches.length} diagram(s) to clean`);

  let result = markdown;
  let diagramIndex = 0;

  for (const match of matches) {
    const originalCode = match[1];
    console.log(`[Mermaid] Processing diagram ${diagramIndex}:`);

    // Validate diagram has actual content and proper diagram type
    const trimmedCode = originalCode.trim();
    const validDiagramTypes = ['flowchart', 'graph', 'sequenceDiagram', 'classDiagram', 'stateDiagram', 'erDiagram', 'journey', 'gantt', 'pie', 'quadrantChart', 'gitGraph', 'mindmap', 'timeline', 'sankey', 'xychart', 'block'];
    const hasValidType = validDiagramTypes.some(type => trimmedCode.startsWith(type));

    if (!hasValidType || trimmedCode.length < 10) {
      console.log(`[Mermaid] Diagram ${diagramIndex}: Invalid or empty diagram, removing`);
      // Remove this diagram entirely from the markdown
      result = result.replace(match[0], '');
      diagramIndex++;
      continue;
    }

    // Unicode to ASCII mapping for common characters in diagrams
    const unicodeToAscii = {
      // Arrows
      '→': '->',
      '←': '<-',
      '↔': '<->',
      '⇒': '=>',
      '⇐': '<=',
      '⇔': '<=>',
      '➔': '->',
      '➜': '->',
      // Math symbols (use text equivalents)
      '∂': 'd/d',
      '∫': 'integral',
      '∑': 'sum',
      '∏': 'product',
      '√': 'sqrt',
      '∞': 'infinity',
      '≈': '~=',
      '≠': '!=',
      '≤': '<=',
      '≥': '>=',
      '±': '+/-',
      '×': 'x',
      '÷': '/',
      '·': '*',
      // Greek letters (common in math) - spell them out
      'α': 'alpha',
      'β': 'beta',
      'γ': 'gamma',
      'δ': 'delta',
      'ε': 'epsilon',
      'θ': 'theta',
      'λ': 'lambda',
      'μ': 'mu',
      'π': 'pi',
      'σ': 'sigma',
      'τ': 'tau',
      'φ': 'phi',
      'ω': 'omega',
      // Dashes
      '–': '-',
      '—': '-',
      '−': '-',
      // Quotes
      [ch(0x201C)]: '"',
      [ch(0x201D)]: '"',
      [ch(0x2018)]: "'",
      [ch(0x2019)]: "'",
      // Other common symbols
      '°': 'deg',
      '¹': '1',
      '²': '2',
      '³': '3',
      '½': '1/2',
      '¼': '1/4',
      '¾': '3/4',
    };

    let cleanedCode = originalCode;

    // Replace known Unicode characters
    Object.entries(unicodeToAscii).forEach(([unicode, ascii]) => {
      cleanedCode = cleanedCode.replace(new RegExp(unicode, 'g'), ascii);
    });

    // Remove any remaining non-ASCII characters (keep only printable ASCII)
    const beforeAscii = cleanedCode;
    cleanedCode = cleanedCode.replace(/[^\x20-\x7E\n\r\t]/g, '');

    if (beforeAscii !== cleanedCode) {
      console.log(`[Mermaid] Diagram ${diagramIndex}: Removed non-ASCII characters`);
      console.log(`[Mermaid] Diagram ${diagramIndex}: Original length: ${originalCode.length}, Cleaned length: ${cleanedCode.length}`);
    }

    // Log the first 200 characters of both original and cleaned
    console.log(`[Mermaid] Diagram ${diagramIndex} ORIGINAL (first 200 chars):`, originalCode.substring(0, 200));
    console.log(`[Mermaid] Diagram ${diagramIndex} CLEANED (first 200 chars):`, cleanedCode.substring(0, 200));

    // Escape special characters in node labels by wrapping in quotes
    // This prevents Mermaid parse errors with parentheses, slashes, etc.
    const escapedCode = cleanedCode.replace(/(\w+)\[([^\]]+)\]/g, (match, nodeId, label) => {
      // Check if label contains special characters that break Mermaid parsing
      if (/[(){}\/=,]/.test(label)) {
        // Escape existing quotes and wrap in quotes
        const escapedLabel = label.replace(/"/g, '\\"');
        console.log(`[Mermaid] Diagram ${diagramIndex}: Escaping label "${label}" -> "${escapedLabel}"`);
        return `${nodeId}["${escapedLabel}"]`;
      }
      return match;
    });

    // Replace the original diagram with cleaned version
    const replacement = '```mermaid\n' + escapedCode + '\n```';
    result = result.replace(match[0], replacement);

    console.log(`[Mermaid] Diagram ${diagramIndex}: Replaced in markdown`);
    diagramIndex++;
  }

  console.log(`[Mermaid] Finished cleaning ${diagramIndex} diagram(s)`);
  return result;
}

// Render markdown to HTML with server-side KaTeX rendering
function renderMarkdownToHTML(markdown) {
  let normalizedMarkdown;
  let html;
  let usedAsciiFallback = false;
  const currencyMapPostRender = new Map();
  let currencyCounterPostRender = 0;

  try {
    // Preprocess: Replace currency with non-$ placeholders to avoid KaTeX conflicts
    // Use XML-style placeholders that won't be interpreted as math
    let processedMarkdown = markdown;

    // Find and replace currency before KaTeX sees it
    processedMarkdown = processedMarkdown.replace(/[$€£¥]\\d+(?:[,\\.]\\d+)*(?:K|M|B)?(?:\\s*[-–—]\\s*[$€£¥]?\\d+(?:K|M|B)?)?/gi, (match) => {
      const placeholder = `«MONEY${String(currencyCounterPostRender).padStart(3, '0')}»`;
      currencyMapPostRender.set(placeholder, match);
      console.log(`[PREPROCESS] Stored currency: ${match} -> ${placeholder}`);
      currencyCounterPostRender++;
      return placeholder;
    });

    // Now normalize any LaTeX-style delimiters to dollar signs
    normalizedMarkdown = normalizeLatexDelimiters(processedMarkdown);

    // Configure marked with KaTeX support
    marked.setOptions({
      breaks: true,
      gfm: true,
      renderer: createMarkedRenderer()
    });

    // Enable KaTeX rendering via marked-katex-extension with Unicode support
    marked.use(markedKatex({
      output: "html",
      throwOnError: false,
      strict: false,
      trust: true,
      unicodeTextInMathMode: true
    }));
    console.log("[RENDER] KaTeX extension loaded");

    // Parse markdown to HTML
    html = marked.parse(normalizedMarkdown);
  } catch (error) {
    console.error("[RENDER] Initial render failed, trying ASCII-safe fallback:", error);
    usedAsciiFallback = true;

    // Fallback: filter to ASCII-safe characters and try again
    // Re-do currency preprocessing for fallback path
    let fallbackMarkdown = markdown;
    fallbackMarkdown = fallbackMarkdown.replace(/[$€£¥]\d+(?:[,\.]\d+)*(?:K|M|B)?(?:\s*[-–—]\s*[$€£¥]?\d+(?:K|M|B)?)?/gi, (match) => {
      const placeholder = `«MONEY${String(currencyCounterPostRender).padStart(3, '0')}»`;
      currencyMapPostRender.set(placeholder, match);
      currencyCounterPostRender++;
      return placeholder;
    });
    normalizedMarkdown = filterToAsciiLatex(normalizeLatexDelimiters(fallbackMarkdown));
    console.log("[RENDER] Filtered to ASCII-safe LaTeX");

    // Reset marked configuration
    marked.setOptions({
      breaks: true,
      gfm: true,
      renderer: createMarkedRenderer()
    });

    // Enable KaTeX rendering with Unicode support
    marked.use(markedKatex({
      output: "html",
      throwOnError: false,
      strict: false,
      trust: true,
      unicodeTextInMathMode: true
    }));

    // Parse markdown to HTML with ASCII-safe content
    html = marked.parse(normalizedMarkdown);
  }

  console.log(`[RENDER] Converted markdown to HTML (${html.length} chars, ASCII fallback: ${usedAsciiFallback})`);
  // Post-process headings to render KaTeX in heading text
  let processedHtml = html;
  // Find all headings with math delimiters and wrap the math properly
  processedHtml = processedHtml.replace(/(<h[1-6][^>]*>)(.*?)(<\/h[1-6]>)/gs, (match, openTag, content, closeTag)=>{
    // If heading contains math delimiters, parse it with marked to render KaTeX
    if (content.includes('$')) {
      const renderedContent = marked.parse(content);
      // Remove any wrapping <p> tags that marked adds
      const cleanContent = renderedContent.replace(/^<p>(.*)<\/p>\n?$/s, '$1').trim();
      return openTag + cleanContent + closeTag;
    }
    return match;
  });
  // Decode HTML entities ONCE at the top level to avoid recursion
  processedHtml = decodeHtmlEntities(processedHtml);

  // Post-process table cells to render any unrendered math
  // (marked-katex-extension sometimes misses math in table cells)
  processedHtml = processedHtml.replace(/<t([dh])([^>]*)>(.*?)<\/t\1>/gs, (match, tag, attrs, cellContent) => {
    // Check if cell contains unrendered math delimiters
    if (cellContent.includes('$') && !cellContent.includes('class="katex"')) {
      let processed = cellContent;

      // Render inline math $...$
      processed = processed.replace(/\$([^\$\n]+?)\$/g, (mathMatch, mathContent) => {
        try {
          const cleanedMath = removeInvisibleCharacters(decodeHtmlEntities(mathContent));
          return katex.renderToString(cleanedMath, {
            throwOnError: false,
            displayMode: false,
            strict: false,
            trust: true
          });
        } catch (e) {
          console.warn('[TABLE] KaTeX failed for inline math:', mathContent);
          return mathMatch;
        }
      });

      // Render display math $$...$$
      processed = processed.replace(/\$\$([\s\S]+?)\$\$/g, (mathMatch, mathContent) => {
        try {
          const cleanedMath = removeInvisibleCharacters(decodeHtmlEntities(mathContent));
          return katex.renderToString(cleanedMath, {
            throwOnError: false,
            displayMode: true,
            strict: false,
            trust: true
          });
        } catch (e) {
          console.warn('[TABLE] KaTeX failed for display math:', mathContent);
          return mathMatch;
        }
      });

      return `<t${tag}${attrs}>${processed}</t${tag}>`;
    }
    return match;
  });

  // Check if KaTeX classes are present
  const hasKatex = processedHtml.includes('class="katex"') || processedHtml.includes('katex-html');
  console.log(`[RENDER] KaTeX detected in output: ${hasKatex}`);

  // Failsafe: Unwrap any standalone numbers that were incorrectly wrapped in LaTeX delimiters
  // This catches cases where AI wrapped plain numbers like $100$ despite instructions
  processedHtml = processedHtml.replace(/<span class="katex">.*?<span class="katex-html"[^>]*>(\d+(?:[,\.]\d+)*(?:K|M|B)?)<\/span>.*?<\/span>/gi, (match, number) => {
    console.log(`[FAILSAFE] Unwrapping incorrectly wrapped number: ${number}`);
    return number;
  });

  // Restore currency amounts from local placeholders (not the old global map)
  let finalHtml = processedHtml;
  if (currencyMapPostRender.size > 0) {
    console.log(`[RESTORE] Restoring ${currencyMapPostRender.size} currency amounts`);
    for (const [placeholder, original] of currencyMapPostRender.entries()) {
      // Replace ALL occurrences of the placeholder
      const regex = new RegExp(placeholder.replace(/[«»]/g, c => '\\' + c), 'g');
      finalHtml = finalHtml.replace(regex, original);
      console.log(`[RESTORE] Replaced ${placeholder} with ${original}`);
    }
  }

  // Convert any remaining fenced-code blocks tagged as Mermaid back into mermaid divs
  finalHtml = finalHtml.replace(/<pre><code class="language-mermaid">([\s\S]*?)<\/code><\/pre>/gi, (_match, inner) => {
    const decoded = decodeHtmlEntities(inner);
    return `<div class="mermaid">${decoded}</div>`;
  });

  return finalHtml;
}
// Call OpenRouter API
async function callOpenRouter(body) {
  console.log("[API] Calling OpenRouter API...");

  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${Deno.env.get("OPENROUTER_API_KEY")}`,
      "Content-Type": "application/json"
    },
    body: JSON.stringify(body)
  });

  console.log("[API] Response status:", response.status);
  console.log("[API] Response headers:", {
    contentType: response.headers.get("content-type"),
    contentLength: response.headers.get("content-length")
  });

  if (!response.ok) {
    const error = await response.text();
    console.error("[API] Error response body:", error);
    throw new Error(`OpenRouter API error: ${response.status} - ${error}`);
  }

  const jsonResponse = await response.json();
  return jsonResponse;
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

// Detect when math likely exists but delimiters are missing
function shouldNormalizeMath(markdown = '') {
  if (!markdown) return false;
  // Heuristic: many math indicators, few or no dollar delimiters
  const indicator = /[∫∑∏∞≈≤≥≠±×÷∈∂∇θπφσΩΔ√]|\b(dA|dx|dy|dz|du|dv|dr|dθ|Jacobian|det|\bJ\b)\b/gi;
  const dollarInline = markdown.match(/\$[^$]+\$/g)?.length || 0;
  const dollarDisplay = markdown.match(/\$\$[\s\S]*?\$\$/g)?.length || 0;
  const hits = (markdown.match(indicator) || []).length;
  // Normalize when there are clear math signals but <2 delimited blocks
  return hits >= 4 && (dollarInline + dollarDisplay) < 2;
}

const MATH_NORMALIZER_MODEL = Deno.env.get('OPENROUTER_MATH_NORMALIZER_MODEL') ?? 'openai/gpt-5-nano';

async function normalizeMathMarkdown(markdown, depth) {
  const system = [
    'You fix Markdown so all mathematical expressions render correctly with KaTeX.',
    'Return only Markdown. Do not emit HTML.',
    'Rules:',
    '- Wrap every math expression in $...$ (inline) or $$...$$ (display).',
    '- Convert Unicode math symbols to LaTeX commands (e.g., ∂->\\partial, ∫->\\int, θ->\\theta, x²->x^{2}, ₁->_{1}).',
    '- Preserve non-math text as-is; keep headings, bullets, tables, and mermaid code blocks unchanged.',
    '- Do not wrap plain numbers or currency.',
    '- Keep Mermaid fenced blocks (```mermaid ... ```) untouched.',
    '- Prefer inline $...$ for short expressions inside list items; use $$...$$ only for standalone equations.'
  ].join('\n');

  const body = {
    model: MATH_NORMALIZER_MODEL,
    messages: [
      { role: 'system', content: system },
      { role: 'user', content: markdown }
    ],
    max_tokens: Math.min(2000, Math.max(800, markdown.length)),
    usage: { include: false },
    reasoning: { effort: 'minimal' }
  };

  const res = await callOpenRouter(body);
  const norm = res?.choices?.[0]?.message?.content;
  return typeof norm === 'string' ? norm : markdown;
}
// Generate notes using OpenRouter
async function generateNotes(content, depth, images = [], userId = null, sourceId = null) {
  const config = DEPTH_CONFIGS[depth] || DEPTH_CONFIGS[2];
  const { systemPrompt, userPrompt } = getNotesPrompt(content, depth);
  console.log(`[NOTES] Generating ${config.name} notes (depth ${depth})`);
  console.log(`[NOTES] Max tokens: ${config.maxCompletionTokens}`);
  const hasImages = Array.isArray(images) && images.length > 0;
  if (hasImages) {
    console.log(`[NOTES] Including ${images.length} image(s) in request`);
  }
  const userContent = hasImages ? [
    {
      type: "text",
      text: userPrompt
    },
    ...formatImageContent(images)
  ] : userPrompt;
  const requestBody = {
    model: MODEL,
    messages: [
      {
        role: "system",
        content: systemPrompt
      },
      {
        role: "user",
        content: userContent
      }
    ],
    max_tokens: config.maxCompletionTokens,
    usage: { include: true },
    reasoning: {
      effort: config.reasoningEffort
    }
  };
  try {
    const response = await callOpenRouter(requestBody);

    // Extract and log cost (for internal analytics)
    let cost = 0;
    if (userId) {
      const costData = extractOpenRouterCost(response);
      cost = costData.cost;
      if (cost > 0) {
        await logCost({
          userId,
          eventType: 'notes',
          sourceType: hasImages ? 'photo' : 'text',
          provider: 'openrouter',
          model: MODEL,
          costDollars: cost,
          tokenUsage: costData.tokenUsage,
          metadata: { source_id: sourceId, depth, images_count: hasImages ? images.length : 0 }
        });
      }
    }

    if (!response.choices || !response.choices[0]?.message) {
      console.error("[NOTES] Invalid response structure:", JSON.stringify(response, null, 2));
      throw new Error("Invalid response from OpenRouter");
    }
    const message = response.choices[0].message;
    let notesContent = message.content;
    // If content is empty but reasoning exists, use that instead
    if (!notesContent && message.reasoning) {
      console.log("[NOTES] Content empty, using reasoning field instead");
      notesContent = message.reasoning;
    }
    if (!notesContent || typeof notesContent !== "string" || notesContent.trim().length === 0) {
      console.error("[NOTES] No valid content in response");
      throw new Error("OpenRouter returned empty response");
    }

    // Clean invisible characters and sanitize any existing math immediately
    notesContent = removeInvisibleCharacters(notesContent);
    notesContent = decodeHtmlEntities(notesContent);
    notesContent = sanitizeMathSegments(notesContent);

    // Clean Mermaid diagrams to ensure ASCII-only characters (async)
    notesContent = await cleanMermaidDiagrams(notesContent);

    // Remove mentions of "(Mermaid)" or similar references that the AI sometimes adds
    notesContent = notesContent.replace(/\s*\(mermaid\)/gi, '');
    notesContent = notesContent.replace(/\s*\(Mermaid diagram\)/gi, '');

    // Optionally fix math/markdown via a lightweight LLM pass if indicators
    // suggest math is present but delimiters are missing
    // DISABLED: The math normalizer model is not reliably adding delimiters
    // try {
    //   if (shouldNormalizeMath(notesContent)) {
    //     console.log('[NOTES] Triggering math normalization pass');
    //     const normalized = await normalizeMathMarkdown(notesContent, depth);
    //     if (normalized && typeof normalized === 'string' && normalized.trim().length > 0) {
    //       notesContent = sanitizeMathSegments(removeInvisibleCharacters(normalized));
    //       console.log('[NOTES] Math normalization completed');
    //     } else {
    //       console.warn('[NOTES] Math normalization returned empty; keeping original');
    //     }
    //   } else {
    //     console.log('[NOTES] Math normalization not needed');
    //   }
    // } catch (normError) {
    //   console.warn('[NOTES] Math normalization failed, using original content:', normError);
    // }
    console.log('[NOTES] Math normalization disabled - relying on main model for delimiters');

    console.log(`[NOTES] Successfully generated notes (${notesContent.length} characters)`);
    return { content: notesContent, cost };
  } catch (error) {
    console.error("[NOTES] Error generating notes:", error);
    throw error;
  }
}
Deno.serve(async (req)=>{
  console.log("[HANDLER] Incoming request");
  console.log("[HANDLER] Method:", req.method);
  console.log("[HANDLER] URL:", req.url);
  console.log("[HANDLER] Headers:", {
    contentType: req.headers.get("content-type"),
    authorization: req.headers.get("authorization") ? "present" : "missing"
  });

  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    console.log("[HANDLER] CORS preflight request");
    return new Response(null, {
      headers: corsHeaders
    });
  }

  // Initialize Supabase client
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !supabaseKey) {
    return new Response(JSON.stringify({ error: "Server configuration error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" }
    });
  }
  const supabase = createClient(supabaseUrl, supabaseKey);

  try {
    console.log("[HANDLER] Parsing request JSON...");
    const requestData = await req.json();

    const { content, depth, sourceId, images = [], userId: bodyUserId } = requestData;

    // Validate input - content can be empty for photo sources with images
    const hasImages = Array.isArray(images) && images.length > 0;

    console.log("[HANDLER] Parsed parameters:", {
      contentLength: content ? content.length : 0,
      depth,
      sourceId,
      hasImages,
      imageCount: images.length
    });

    // Acting user: verified JWT (body userId is only honored on trusted internal calls)
    const userId = await resolveCaller(req, bodyUserId);
    if (!userId) {
      return new Response(JSON.stringify({ error: "User authentication required" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    // Check if user has minimum credits before processing
    const { data: creditCheck, error: creditCheckError } = await supabase
      .rpc('check_min_credits', { p_user_id: userId, p_minimum: 10 });

    if (creditCheckError) {
      console.error('[NOTES] Credit check failed:', creditCheckError);
      return new Response(JSON.stringify({ error: "Failed to check credit balance" }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    if (!creditCheck.has_credits) {
      return new Response(JSON.stringify({
        error: "insufficient_credits",
        message: "You need at least 10 credits to generate notes. Watch an ad to earn more credits.",
        balance: creditCheck.balance
      }), {
        status: 402,
        headers: { ...corsHeaders, "Content-Type": "application/json" }
      });
    }

    if ((!content || typeof content !== "string") && !hasImages) {
      console.error("[HANDLER] Validation failed: no content and no images");
      return new Response(JSON.stringify({
        error: "Invalid content parameter - either content or images must be provided"
      }), {
        status: 400,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }
    if (!depth || depth < 1 || depth > 4) {
      console.error("[HANDLER] Validation failed: invalid depth:", depth);
      return new Response(JSON.stringify({
        error: "Invalid depth parameter (must be 1-4)"
      }), {
        status: 400,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }
    if (!sourceId) {
      console.error("[HANDLER] Validation failed: missing sourceId");
      return new Response(JSON.stringify({
        error: "Missing sourceId parameter"
      }), {
        status: 400,
        headers: {
          ...corsHeaders,
          "Content-Type": "application/json"
        }
      });
    }

    console.log(`[NOTES] Request received for sourceId: ${sourceId}, depth: ${depth}`);
    console.log(`[NOTES] Content length: ${content ? content.length : 0} characters`);
    if (Array.isArray(images) && images.length > 0) {
      console.log(`[NOTES] Received ${images.length} image(s)`);
    }

    // Truncate content if too long (max ~8000 words / ~40k chars for context window)
    const maxContentLength = 40000;
    const truncatedContent = content && content.length > maxContentLength ? content.substring(0, maxContentLength) + "\n\n[Content truncated due to length]" : (content || "");
    if (content && content.length > maxContentLength) {
      console.log(`[NOTES] Content truncated from ${content.length} to ${maxContentLength} chars`);
    }

    console.log("[NOTES] Starting note generation...");
    // Generate notes
    const { content: markdownContent, cost } = await generateNotes(truncatedContent, depth, images, userId, sourceId);
    console.log("[NOTES] Note generation completed");
    console.log("[NOTES] Markdown content length:", markdownContent.length);

    // Deduct credits from user balance (server-side conversion from cost to credits)
    if (cost > 0) {
      const { data: deductResult, error: deductError } = await supabase
        .rpc('deduct_credits_internal', {
          p_user_id: userId,
          p_cost_dollars: cost,
          p_action_type: 'notes'
        });

      if (deductError) {
        console.error('[NOTES] Failed to deduct credits:', deductError);
        return new Response(JSON.stringify({ error: "Failed to process credit deduction" }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      if (!deductResult?.success) {
        return new Response(JSON.stringify({
          error: "credit_deduction_failed",
          message: "Failed to deduct credits"
        }), {
          status: 500,
          headers: { ...corsHeaders, "Content-Type": "application/json" }
        });
      }

      console.log('[NOTES] Credits deducted successfully, new balance:', deductResult.new_balance);
    }

    console.log("[HANDLER] Starting HTML rendering...");
    // Render markdown to HTML with server-side KaTeX
    const htmlContent = renderMarkdownToHTML(markdownContent);
    console.log("[HANDLER] HTML rendering completed");
    console.log("[HANDLER] HTML content length:", htmlContent.length);

    const response = {
      success: true,
      content: htmlContent
    };

    console.log("[HANDLER] Sending success response");
    return new Response(JSON.stringify(response), {
      status: 200,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json"
      }
    });
  } catch (error) {
    console.error("[HANDLER] Error occurred:", error);
    console.error("[HANDLER] Error type:", error?.constructor?.name);
    console.error("[HANDLER] Error message:", error instanceof Error ? error.message : String(error));
    if (error instanceof Error && error.stack) {
      console.error("[HANDLER] Stack trace:", error.stack);
    }

    return new Response(JSON.stringify({
      error: error instanceof Error ? error.message : "Unknown error occurred"
    }), {
      status: 500,
      headers: {
        ...corsHeaders,
        "Content-Type": "application/json"
      }
    });
  }
});
