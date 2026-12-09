/**
 * Utility functions to clean up transcribed text by removing non-speech tokens
 * Non-speech tokens are typically enclosed in parentheses () or brackets []
 * Examples: (music), (applause), (silence), [music], [applause], [noise]
 */

/**
 * Remove non-speech tokens from text
 * Removes content in parentheses: (text) and brackets: [text]
 * Also cleans up extra whitespace that results from removal
 *
 * @param text The transcribed text to clean
 * @returns Cleaned text with non-speech tokens removed
 */
export function cleanTranscriptText(text: string): string {
  if (!text || typeof text !== 'string') {
    return text;
  }

  // Remove content in parentheses: (anything)
  let cleaned = text.replace(/\s*\([^)]*\)\s*/g, ' ');

  // Remove content in brackets: [anything]
  cleaned = cleaned.replace(/\s*\[[^\]]*\]\s*/g, ' ');

  // Clean up multiple spaces that may have been created
  cleaned = cleaned.replace(/\s+/g, ' ');

  // Trim leading and trailing whitespace
  cleaned = cleaned.trim();

  return cleaned;
}

/**
 * Check if text contains non-speech tokens
 *
 * @param text The text to check
 * @returns True if text contains parentheses or brackets
 */
export function hasNonSpeechTokens(text: string): boolean {
  if (!text || typeof text !== 'string') {
    return false;
  }
  return /[\(\)\[\]]/.test(text);
}

/**
 * Extract only non-speech tokens from text
 * Useful for debugging or logging what was removed
 *
 * @param text The text to extract tokens from
 * @returns Array of extracted non-speech tokens
 */
export function extractNonSpeechTokens(text: string): string[] {
  if (!text || typeof text !== 'string') {
    return [];
  }

  const tokens: string[] = [];

  // Extract parentheses content
  const parenthesesMatches = text.match(/\([^)]*\)/g);
  if (parenthesesMatches) {
    tokens.push(...parenthesesMatches);
  }

  // Extract bracket content
  const bracketMatches = text.match(/\[[^\]]*\]/g);
  if (bracketMatches) {
    tokens.push(...bracketMatches);
  }

  return tokens;
}
