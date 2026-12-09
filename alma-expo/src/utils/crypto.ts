import * as Crypto from 'expo-crypto';

export type ContentId = string; // Format: "abc123..." (64-char hex) or "abc123...xyz.ext" (with extension)
export type HashAlgorithm = 'sha256' | 'sha1' | 'md5';

export interface ContentHash {
  algorithm: HashAlgorithm;
  digest: string;
  contentId: ContentId;
}

/**
 * Generate a SHA-256 hash from string content
 */
export async function hashContent(content: string, algorithm: HashAlgorithm = 'sha256'): Promise<ContentHash> {
  try {
    const digest = await Crypto.digestStringAsync(
      algorithm === 'sha256' ? Crypto.CryptoDigestAlgorithm.SHA256 :
      algorithm === 'sha1' ? Crypto.CryptoDigestAlgorithm.SHA1 :
      Crypto.CryptoDigestAlgorithm.MD5,
      content,
      { encoding: Crypto.CryptoEncoding.HEX }
    );

    const contentId: ContentId = digest; // Just the hash, no prefix

    return {
      algorithm,
      digest,
      contentId
    };
  } catch (error) {
    console.error('Failed to hash content:', error);
    throw new Error(`Content hashing failed: ${error}`);
  }
}

/**
 * Generate a SHA-256 hash from file content
 */
export async function hashFile(filePath: string, algorithm: HashAlgorithm = 'sha256'): Promise<ContentHash> {
  try {
    const digest = await Crypto.digestStringAsync(
      algorithm === 'sha256' ? Crypto.CryptoDigestAlgorithm.SHA256 :
      algorithm === 'sha1' ? Crypto.CryptoDigestAlgorithm.SHA1 :
      Crypto.CryptoDigestAlgorithm.MD5,
      filePath,
      { encoding: Crypto.CryptoEncoding.HEX }
    );

    const contentId: ContentId = digest; // Just the hash, no prefix

    return {
      algorithm,
      digest,
      contentId
    };
  } catch (error) {
    console.error('Failed to hash file:', error);
    throw new Error(`File hashing failed: ${error}`);
  }
}

/**
 * Parse a content ID to extract hash and optional extension
 */
export function parseContentId(contentId: ContentId): { hash: string; extension?: string } | null {
  try {
    // Check if contentId has extension (e.g., "abc123.wav")
    const lastDot = contentId.lastIndexOf('.');
    if (lastDot > 0 && lastDot < contentId.length - 1) {
      return {
        hash: contentId.substring(0, lastDot),
        extension: contentId.substring(lastDot + 1)
      };
    }

    // No extension, just hash
    return {
      hash: contentId
    };
  } catch (error) {
    console.warn('Failed to parse content ID:', contentId, error);
    return null;
  }
}

/**
 * Validate that a content ID has the correct format
 */
export function isValidContentId(contentId: string): contentId is ContentId {
  if (!contentId) return false;

  const parsed = parseContentId(contentId);
  if (!parsed) return false;

  // Validate hash is 64-char hex (SHA-256)
  return parsed.hash.length === 64 && /^[a-f0-9]+$/.test(parsed.hash);
}

/**
 * Generate a short version of content ID for display (first 12 chars)
 */
export function shortContentId(contentId: ContentId): string {
  const parsed = parseContentId(contentId);
  if (!parsed) return contentId.substring(0, 12);

  const short = parsed.hash.substring(0, 12);
  return parsed.extension ? `${short}.${parsed.extension}` : short;
}

/**
 * Generate a random content-addressable ID for temporary or placeholder content
 */
export async function generateTempContentId(): Promise<ContentId> {
  const randomBytes = await Crypto.getRandomBytesAsync(32);
  const hex = Array.from(randomBytes)
    .map(b => b.toString(16).padStart(2, '0'))
    .join('');

  return `temp_${hex}`;
}

/**
 * Check if a content ID is temporary/placeholder
 */
export function isTempContentId(contentId: ContentId): boolean {
  return contentId ? contentId.startsWith('temp_') : false;
}

/**
 * Utility to generate content ID from buffer/binary data
 */
export async function hashBuffer(buffer: ArrayBuffer, algorithm: HashAlgorithm = 'sha256'): Promise<ContentHash> {
  try {
    // Convert ArrayBuffer to hex string for expo-crypto
    const uint8Array = new Uint8Array(buffer);
    const hexString = Array.from(uint8Array)
      .map(b => b.toString(16).padStart(2, '0'))
      .join('');

    const digest = await Crypto.digestStringAsync(
      algorithm === 'sha256' ? Crypto.CryptoDigestAlgorithm.SHA256 :
      algorithm === 'sha1' ? Crypto.CryptoDigestAlgorithm.SHA1 :
      Crypto.CryptoDigestAlgorithm.MD5,
      hexString,
      { encoding: Crypto.CryptoEncoding.HEX }
    );

    const contentId: ContentId = digest; // Just the hash, no prefix

    return {
      algorithm,
      digest,
      contentId
    };
  } catch (error) {
    console.error('Failed to hash buffer:', error);
    throw new Error(`Buffer hashing failed: ${error}`);
  }
}