export interface FetchedContent {
  text: string;
  title: string;
  markdown: string;
  url: string;
  error?: string;
  pageTitle?: string; // Page title from HTML <title>
  faviconUrl?: string; // Favicon URL
}

/**
 * Extracts favicon URL from HTML
 */
function extractFaviconUrl(html: string, baseUrl: string): string | undefined {
  // Look for favicon in various meta tags and link elements
  const patterns = [
    /<link[^>]*rel=["']apple-touch-icon["'][^>]*href=["']([^"']+)["']/i,
    /<link[^>]*rel=["']icon["'][^>]*href=["']([^"']+)["']/i,
    /<link[^>]*rel=["']shortcut icon["'][^>]*href=["']([^"']+)["']/i,
    /<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match && match[1]) {
      let faviconUrl = match[1];
      // Make absolute URL if relative
      if (!faviconUrl.startsWith('http')) {
        const urlObj = new URL(baseUrl);
        if (faviconUrl.startsWith('/')) {
          faviconUrl = `${urlObj.protocol}//${urlObj.host}${faviconUrl}`;
        } else {
          faviconUrl = `${urlObj.protocol}//${urlObj.host}/${faviconUrl}`;
        }
      }
      return faviconUrl;
    }
  }

  // Fallback to common favicon location
  try {
    const urlObj = new URL(baseUrl);
    return `${urlObj.protocol}//${urlObj.host}/favicon.ico`;
  } catch {
    return undefined;
  }
}

/**
 * Extracts the main content from HTML using a simple readability algorithm
 */
function extractMainContent(html: string): { title: string; content: string } {
  // Remove script and style tags
  let cleanHtml = html.replace(/<script\b[^<]*(?:(?!<\/script>)<[^<]*)*<\/script>/gi, '');
  cleanHtml = cleanHtml.replace(/<style\b[^<]*(?:(?!<\/style>)<[^<]*)*<\/style>/gi, '');

  // Remove comments
  cleanHtml = cleanHtml.replace(/<!--[\s\S]*?-->/g, '');

  // Try to extract title
  let title = 'Untitled';
  const titleMatch = cleanHtml.match(/<title[^>]*>([^<]+)<\/title>/i);
  if (titleMatch && titleMatch[1]) {
    title = titleMatch[1].trim();
  } else {
    const h1Match = cleanHtml.match(/<h1[^>]*>([^<]+)<\/h1>/i);
    if (h1Match && h1Match[1]) {
      title = h1Match[1].trim();
    }
  }

  // Try to find main content area
  // Look for common content containers
  const contentPatterns = [
    /<article[^>]*>([\s\S]*?)<\/article>/i,
    /<main[^>]*>([\s\S]*?)<\/main>/i,
    /<div[^>]*class="[^"]*content[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*class="[^"]*post[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*class="[^"]*article[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
    /<div[^>]*id="[^"]*content[^"]*"[^>]*>([\s\S]*?)<\/div>/i,
  ];

  let content = '';
  for (const pattern of contentPatterns) {
    const match = cleanHtml.match(pattern);
    if (match && match[1]) {
      content = match[1];
      break;
    }
  }

  // If no content container found, use body
  if (!content) {
    const bodyMatch = cleanHtml.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    if (bodyMatch && bodyMatch[1]) {
      content = bodyMatch[1];
    } else {
      content = cleanHtml;
    }
  }

  // Remove navigation, header, footer, sidebar elements
  content = content.replace(/<nav\b[^<]*(?:(?!<\/nav>)<[^<]*)*<\/nav>/gi, '');
  content = content.replace(/<header\b[^<]*(?:(?!<\/header>)<[^<]*)*<\/header>/gi, '');
  content = content.replace(/<footer\b[^<]*(?:(?!<\/footer>)<[^<]*)*<\/footer>/gi, '');
  content = content.replace(/<aside\b[^<]*(?:(?!<\/aside>)<[^<]*)*<\/aside>/gi, '');
  content = content.replace(/<div[^>]*class="[^"]*sidebar[^"]*"[^>]*>[\s\S]*?<\/div>/gi, '');
  content = content.replace(/<div[^>]*class="[^"]*menu[^"]*"[^>]*>[\s\S]*?<\/div>/gi, '');

  return { title, content };
}

/**
 * Converts HTML to clean markdown text using regex (React Native compatible)
 */
function htmlToMarkdown(html: string): string {
  let markdown = html;

  // Convert headings
  markdown = markdown.replace(/<h1[^>]*>(.*?)<\/h1>/gi, '\n# $1\n');
  markdown = markdown.replace(/<h2[^>]*>(.*?)<\/h2>/gi, '\n## $1\n');
  markdown = markdown.replace(/<h3[^>]*>(.*?)<\/h3>/gi, '\n### $1\n');
  markdown = markdown.replace(/<h4[^>]*>(.*?)<\/h4>/gi, '\n#### $1\n');
  markdown = markdown.replace(/<h5[^>]*>(.*?)<\/h5>/gi, '\n##### $1\n');
  markdown = markdown.replace(/<h6[^>]*>(.*?)<\/h6>/gi, '\n###### $1\n');

  // Convert strong/bold
  markdown = markdown.replace(/<(?:strong|b)[^>]*>(.*?)<\/(?:strong|b)>/gi, '**$1**');

  // Convert em/italic
  markdown = markdown.replace(/<(?:em|i)[^>]*>(.*?)<\/(?:em|i)>/gi, '*$1*');

  // Convert strikethrough
  markdown = markdown.replace(/<(?:del|s|strike)[^>]*>(.*?)<\/(?:del|s|strike)>/gi, '~~$1~~');

  // Convert links
  markdown = markdown.replace(/<a[^>]*href=["']([^"']*)["'][^>]*>(.*?)<\/a>/gi, '[$2]($1)');

  // Convert images (extract alt text)
  markdown = markdown.replace(/<img[^>]*alt=["']([^"']*)["'][^>]*>/gi, '[Image: $1]');
  markdown = markdown.replace(/<img[^>]*>/gi, '');

  // Convert code
  markdown = markdown.replace(/<code[^>]*>(.*?)<\/code>/gi, '`$1`');

  // Convert pre/code blocks
  markdown = markdown.replace(/<pre[^>]*><code[^>]*>(.*?)<\/code><\/pre>/gis, '\n```\n$1\n```\n');
  markdown = markdown.replace(/<pre[^>]*>(.*?)<\/pre>/gis, '\n```\n$1\n```\n');

  // Convert lists
  markdown = markdown.replace(/<li[^>]*>(.*?)<\/li>/gi, '- $1\n');
  markdown = markdown.replace(/<\/?[ou]l[^>]*>/gi, '\n');

  // Convert blockquotes
  markdown = markdown.replace(/<blockquote[^>]*>(.*?)<\/blockquote>/gis, (match, content) => {
    return '\n> ' + content.trim().replace(/\n/g, '\n> ') + '\n';
  });

  // Convert paragraphs
  markdown = markdown.replace(/<p[^>]*>(.*?)<\/p>/gi, '$1\n\n');

  // Convert line breaks
  markdown = markdown.replace(/<br\s*\/?>/gi, '\n');

  // Remove remaining HTML tags
  markdown = markdown.replace(/<[^>]+>/g, '');

  // Decode HTML entities
  markdown = markdown.replace(/&nbsp;/g, ' ');
  markdown = markdown.replace(/&amp;/g, '&');
  markdown = markdown.replace(/&lt;/g, '<');
  markdown = markdown.replace(/&gt;/g, '>');
  markdown = markdown.replace(/&quot;/g, '"');
  markdown = markdown.replace(/&#39;/g, "'");
  markdown = markdown.replace(/&apos;/g, "'");

  // Clean up excessive whitespace
  markdown = markdown.replace(/\n{3,}/g, '\n\n');
  markdown = markdown.trim();

  return markdown;
}

/**
 * Converts markdown to plain text
 */
function markdownToPlainText(markdown: string): string {
  let text = markdown;

  // Remove markdown formatting
  text = text.replace(/^#{1,6}\s+/gm, ''); // Headers
  text = text.replace(/\*\*(.+?)\*\*/g, '$1'); // Bold
  text = text.replace(/\*(.+?)\*/g, '$1'); // Italic
  text = text.replace(/~~(.+?)~~/g, '$1'); // Strikethrough
  text = text.replace(/\[([^\]]+)\]\([^\)]+\)/g, '$1'); // Links
  text = text.replace(/`([^`]+)`/g, '$1'); // Inline code
  text = text.replace(/```[\s\S]*?```/g, ''); // Code blocks
  text = text.replace(/^\s*[-*+]\s+/gm, ''); // List items
  text = text.replace(/^\s*\d+\.\s+/gm, ''); // Numbered lists
  text = text.replace(/^>\s+/gm, ''); // Blockquotes

  // Clean up extra whitespace
  text = text.replace(/\n{3,}/g, '\n\n');
  text = text.trim();

  return text;
}

/**
 * Detects if content is an access denial or bot protection message
 * Only checks extracted text to avoid false positives from scripts/meta tags in HTML
 */
function isAccessDenied(text: string): { denied: boolean; pattern?: string; matchedText?: string } {
  // More specific patterns that indicate actual blocking, not just presence of security tools
  const denialPatterns = [
    { name: 'access denied', regex: /access denied/i },
    { name: 'permission denied', regex: /permission denied/i },
    { name: '403 forbidden', regex: /403 forbidden/i },
    { name: 'no permission (don\'t)', regex: /you don't have permission/i },
    { name: 'no permission (do not)', regex: /you do not have permission/i },
    { name: 'cloudflare challenge', regex: /enable javascript and cookies to continue/i },
    { name: 'cloudflare blocked', regex: /this request has been blocked/i },
    { name: 'cloudflare challenge page', regex: /checking if the site connection is secure/i },
    { name: 'browser check', regex: /checking your browser before accessing/i },
    { name: 'human verification required', regex: /please (verify|complete|solve).*(you are|you're) (a )?human/i },
    { name: 'captcha required', regex: /please (complete|solve) (the )?captcha/i },
    { name: 'error reference', regex: /reference #\d+\./i },
    { name: 'error url', regex: /https?:\/\/errors\./i },
    { name: 'bot detected', regex: /detected (as|that you are) (a )?bot/i },
    { name: 'automated traffic', regex: /automated traffic.*blocked/i },
  ];

  for (const { name, regex } of denialPatterns) {
    const match = text.match(regex);
    if (match) {
      // Get context around the match (50 chars before and after)
      const matchIndex = text.indexOf(match[0]);
      const start = Math.max(0, matchIndex - 50);
      const end = Math.min(text.length, matchIndex + match[0].length + 50);
      const context = text.substring(start, end);

      return {
        denied: true,
        pattern: name,
        matchedText: context.trim(),
      };
    }
  }

  return { denied: false };
}

/**
 * Fetches content from a JavaScript-rendered page using Jina AI Reader
 */
async function fetchWithJinaReader(url: string): Promise<{ text: string; title: string; markdown: string } | null> {
  try {
    console.log(`[Jina Reader] Attempting to fetch JS-rendered content from: ${url}`);

    const jinaUrl = `https://r.jina.ai/${url}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 45000); // Longer timeout for Jina

    const response = await fetch(jinaUrl, {
      headers: {
        'Accept': 'text/plain',
        'X-Return-Format': 'text',
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    console.log(`[Jina Reader] Status: ${response.status} ${response.statusText}`);

    if (!response.ok) {
      return null;
    }

    const text = await response.text();
    console.log(`[Jina Reader] Extracted text length: ${text.length} characters`);

    if (text.length < 50) {
      return null;
    }

    // Check for access denial or bot protection
    const denialCheck = isAccessDenied(text);
    if (denialCheck.denied) {
      console.log(`[Jina Reader] Access denied or bot protection detected`);
      console.log(`[Jina Reader] Matched pattern: "${denialCheck.pattern}"`);
      console.log(`[Jina Reader] Context: "${denialCheck.matchedText}"`);
      throw new Error('Access denied. This website blocks automated access.');
    }

    // Extract title from first line or first heading
    let title = 'Untitled';
    const lines = text.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      if (trimmed.length > 0 && trimmed.length < 200) {
        // Remove markdown heading markers
        title = trimmed.replace(/^#+\s*/, '').trim();
        if (title) break;
      }
    }

    return {
      text,
      title,
      markdown: text, // Jina already returns clean text
    };
  } catch (error) {
    console.log(`[Jina Reader] Failed:`, error);
    throw error; // Re-throw to propagate access denied errors
  }
}

/**
 * Fetches content from a URL and converts it to readable format
 */
export async function fetchUrlContent(url: string): Promise<FetchedContent> {
  try {
    // Check if it's a YouTube URL first
    if (isYouTubeUrl(url)) {
      console.log('[URL Fetch] YouTube URL detected, using transcription service');

      const { youtubeTranscriptionService } = await import('./youtubeTranscription');
      const result = await youtubeTranscriptionService.transcribe(url);

      if (!result.success) {
        throw new Error(result.error || 'Failed to transcribe YouTube video');
      }

      // Extract title from video ID or use a default
      const videoId = youtubeTranscriptionService.extractVideoId(url);
      const title = `YouTube Video ${videoId || 'Transcript'}`;

      return {
        text: result.text || '',
        title,
        markdown: result.text || '',
        url,
      };
    }

    // Normalize and validate URL
    const normalizedUrl = normalizeUrl(url);
    const urlObj = new URL(normalizedUrl);
    if (!urlObj.protocol.startsWith('http')) {
      throw new Error('Only HTTP and HTTPS URLs are supported');
    }

    // Fetch the content with manual timeout implementation
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    try {
      const response = await fetch(normalizedUrl, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AlmaApp/1.0)',
        },
        signal: controller.signal,
      });

      clearTimeout(timeoutId);

      // Log response status code to console
      console.log(`[URL Fetch] ${normalizedUrl} - Status: ${response.status} ${response.statusText}`);

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}: ${response.statusText}`);
      }

      const contentType = response.headers.get('content-type') || '';

      // Check if it's HTML
      if (!contentType.includes('text/html')) {
        throw new Error('URL does not contain HTML content. Please use a webpage URL.');
      }

      const html = await response.text();

      // Log HTML size for debugging
      console.log(`[URL Fetch] HTML size: ${html.length} bytes`);

      // Extract main content
      const { title, content } = extractMainContent(html);

      // Extract favicon and page title
      const faviconUrl = extractFaviconUrl(html, normalizedUrl);

      // Convert to markdown
      const markdown = htmlToMarkdown(content);

      // Convert to plain text
      const text = markdownToPlainText(markdown);

      // Log extracted content details
      console.log(`[URL Fetch] Extracted text length: ${text.length} characters`);
      console.log(`[URL Fetch] Title: "${title}"`);
      console.log(`[URL Fetch] Favicon URL: "${faviconUrl}"`);

      // Check for access denial only in extracted text (not HTML to avoid false positives from scripts)
      const denialCheck = isAccessDenied(text);

      if (denialCheck.denied) {
        console.log(`[URL Fetch] Access denied or bot protection detected`);
        console.log(`[URL Fetch] Matched pattern: "${denialCheck.pattern}"`);
        console.log(`[URL Fetch] Context: "${denialCheck.matchedText}"`);
        console.log(`[URL Fetch] Full extracted text: "${text}"`);
        throw new Error('Access denied. This website blocks automated access.');
      }

      // Check if content is mostly just markup/metadata (images, links, etc.)
      const markupRatio = (text.match(/\[Image[^\]]*\]|\[.*?\]\(.*?\)|undefined|Untitled/gi) || []).length;
      const wordCount = text.split(/\s+/).filter(w => w.length > 3).length;
      const looksLikeMarkup = markupRatio > 5 || wordCount < 20;

      console.log(`[URL Fetch] Content analysis - markup items: ${markupRatio}, words: ${wordCount}, looks like markup: ${looksLikeMarkup}`);

      // Validate we got meaningful content
      if (text.length < 50 || looksLikeMarkup) {
        if (looksLikeMarkup) {
          console.log(`[URL Fetch] Content appears to be mostly markup/metadata rather than actual text.`);
        } else {
          console.log(`[URL Fetch] Content too short (${text.length} chars). Likely JavaScript-rendered page.`);
        }
        console.log(`[URL Fetch] Trying Jina AI Reader as fallback...`);

        // Try Jina AI Reader for JavaScript-rendered content
        try {
          const jinaResult = await fetchWithJinaReader(normalizedUrl);

          if (jinaResult) {
            console.log(`[Jina Reader] Success! Extracted ${jinaResult.text.length} characters`);
            return {
              text: jinaResult.text,
              title: jinaResult.title,
              markdown: jinaResult.markdown,
              url,
              pageTitle: jinaResult.title,
              faviconUrl,
            };
          }
        } catch (jinaError: any) {
          // If Jina detected access denial, throw that specific error
          if (jinaError.message?.includes('Access denied')) {
            throw jinaError;
          }
          // Otherwise, continue to generic error below
          console.log(`[Jina Reader] Could not fetch with fallback`);
        }

        throw new Error('Could not extract meaningful content from this URL. The page might require JavaScript or login.');
      }

      return {
        text,
        title,
        markdown,
        url,
        pageTitle: title,
        faviconUrl,
      };
    } catch (fetchError: any) {
      clearTimeout(timeoutId);
      throw fetchError;
    }
  } catch (error: any) {
    console.error('Error fetching URL content:', error);

    let errorMessage = 'Failed to fetch content from URL';

    if (error.name === 'AbortError' || error.message?.includes('timeout')) {
      errorMessage = 'Request timed out. The website took too long to respond.';
    } else if (error.message?.includes('Network request failed')) {
      errorMessage = 'Network error. Please check your internet connection.';
    } else if (error.message) {
      errorMessage = error.message;
    }

    return {
      text: '',
      title: '',
      markdown: '',
      url,
      error: errorMessage,
      pageTitle: '',
      faviconUrl: undefined,
    };
  }
}

/**
 * Normalizes a URL by adding https:// if no protocol is present
 */
export function normalizeUrl(urlString: string): string {
  const trimmed = urlString.trim();
  if (!trimmed.match(/^https?:\/\//i)) {
    return `https://${trimmed}`;
  }
  return trimmed;
}

/**
 * Validates if a URL is likely to be fetchable
 */
export function isValidHttpUrl(urlString: string): boolean {
  try {
    const normalized = normalizeUrl(urlString);
    const url = new URL(normalized);
    return url.protocol === 'http:' || url.protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Checks if URL is a YouTube video
 */
export function isYouTubeUrl(url: string): boolean {
  return url.includes('youtube.com') || url.includes('youtu.be');
}
