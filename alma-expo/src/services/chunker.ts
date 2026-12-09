/**
 * Text Chunking Service
 *
 * Splits large text content into smaller, overlapping chunks for RAG retrieval.
 * Respects sentence boundaries to maintain context coherence.
 */

import { Chunk, ChunkingConfig } from '../types/rag';

const DEFAULT_CONFIG: ChunkingConfig = {
  chunkSize: 2500, // ~625 tokens - optimized for precision
  overlapSize: 100,
  minChunkSize: 300,
  respectSentences: true,
};

/**
 * Splits text into sentences using multiple delimiters
 */
function splitIntoSentences(text: string): string[] {
  // Match sentence endings: . ! ? followed by space/newline or end of string
  // Also handle common abbreviations (Dr., Mr., etc.)
  const sentenceRegex = /([^.!?\n]+[.!?\n]+|[^.!?\n]+$)/g;
  const matches = text.match(sentenceRegex) || [];
  return matches.map(s => s.trim()).filter(s => s.length > 0);
}

/**
 * Creates a single chunk with metadata
 */
function createChunk(
  text: string,
  sourceId: string,
  startChar: number,
  endChar: number,
  index: number,
  sourceTitle?: string
): Chunk {
  return {
    id: `${sourceId}_chunk_${index}`,
    sourceId,
    text: text.trim(),
    startChar,
    endChar,
    index,
    sourceTitle,
    createdAt: new Date(),
  };
}

/**
 * Chunks text while respecting sentence boundaries
 */
function chunkWithSentences(
  text: string,
  sourceId: string,
  config: ChunkingConfig,
  sourceTitle?: string
): Chunk[] {
  const sentences = splitIntoSentences(text);
  const chunks: Chunk[] = [];
  let currentChunk: string[] = [];
  let currentLength = 0;
  let chunkStartChar = 0;
  let chunkIndex = 0;

  for (let i = 0; i < sentences.length; i++) {
    const sentence = sentences[i];
    const sentenceLength = sentence.length;

    // If single sentence exceeds chunk size, split it
    if (sentenceLength > config.chunkSize) {
      // Save current chunk if it exists
      if (currentChunk.length > 0) {
        const chunkText = currentChunk.join(' ');
        chunks.push(
          createChunk(
            chunkText,
            sourceId,
            chunkStartChar,
            chunkStartChar + chunkText.length,
            chunkIndex++,
            sourceTitle
          )
        );
        currentChunk = [];
        currentLength = 0;
      }

      // Split long sentence into character-based chunks
      const longSentenceChunks = chunkByCharacters(
        sentence,
        sourceId,
        config.chunkSize,
        config.overlapSize,
        chunkStartChar,
        chunkIndex,
        sourceTitle
      );
      chunks.push(...longSentenceChunks);
      chunkIndex += longSentenceChunks.length;
      chunkStartChar = longSentenceChunks[longSentenceChunks.length - 1].endChar;
      continue;
    }

    // Check if adding this sentence would exceed chunk size
    if (currentLength + sentenceLength > config.chunkSize && currentChunk.length > 0) {
      // Save current chunk
      const chunkText = currentChunk.join(' ');
      chunks.push(
        createChunk(
          chunkText,
          sourceId,
          chunkStartChar,
          chunkStartChar + chunkText.length,
          chunkIndex++,
          sourceTitle
        )
      );

      // Start new chunk with overlap
      // Keep last few sentences for context
      const overlapSentences: string[] = [];
      let overlapLength = 0;
      for (let j = currentChunk.length - 1; j >= 0; j--) {
        const s = currentChunk[j];
        if (overlapLength + s.length <= config.overlapSize) {
          overlapSentences.unshift(s);
          overlapLength += s.length;
        } else {
          break;
        }
      }

      chunkStartChar = chunkStartChar + chunkText.length - overlapLength;
      currentChunk = overlapSentences;
      currentLength = overlapLength;
    }

    // Add sentence to current chunk
    currentChunk.push(sentence);
    currentLength += sentenceLength;
  }

  // Add final chunk if it exists and meets minimum size
  if (currentChunk.length > 0 && currentLength >= config.minChunkSize) {
    const chunkText = currentChunk.join(' ');
    chunks.push(
      createChunk(
        chunkText,
        sourceId,
        chunkStartChar,
        chunkStartChar + chunkText.length,
        chunkIndex,
        sourceTitle
      )
    );
  } else if (currentChunk.length > 0 && chunks.length > 0) {
    // If final chunk is too small, append to previous chunk
    const lastChunk = chunks[chunks.length - 1];
    const combinedText = lastChunk.text + ' ' + currentChunk.join(' ');
    chunks[chunks.length - 1] = {
      ...lastChunk,
      text: combinedText,
      endChar: chunkStartChar + currentChunk.join(' ').length,
    };
  }

  return chunks;
}

/**
 * Simple character-based chunking (fallback for very long sentences)
 */
function chunkByCharacters(
  text: string,
  sourceId: string,
  chunkSize: number,
  overlapSize: number,
  startOffset: number,
  startIndex: number,
  sourceTitle?: string
): Chunk[] {
  const chunks: Chunk[] = [];
  let start = 0;
  let index = startIndex;

  while (start < text.length) {
    const end = Math.min(start + chunkSize, text.length);
    const chunkText = text.slice(start, end);

    chunks.push(
      createChunk(
        chunkText,
        sourceId,
        startOffset + start,
        startOffset + end,
        index++,
        sourceTitle
      )
    );

    // Move to next chunk with overlap
    start = end - overlapSize;
    if (start >= text.length - overlapSize) break;
  }

  return chunks;
}

/**
 * Main chunking function
 *
 * @param text - The source text to chunk
 * @param sourceId - Unique identifier for the source
 * @param sourceTitle - Optional title for context
 * @param config - Chunking configuration (optional)
 * @returns Array of chunks with metadata
 */
export function chunkText(
  text: string,
  sourceId: string,
  sourceTitle?: string,
  config: Partial<ChunkingConfig> = {}
): Chunk[] {
  const finalConfig: ChunkingConfig = { ...DEFAULT_CONFIG, ...config };

  // Handle empty or very short text
  if (text.length === 0) {
    return [];
  }

  if (text.length <= finalConfig.minChunkSize) {
    return [createChunk(text, sourceId, 0, text.length, 0, sourceTitle)];
  }

  // Use sentence-aware chunking if enabled
  if (finalConfig.respectSentences) {
    return chunkWithSentences(text, sourceId, finalConfig, sourceTitle);
  }

  // Fallback to simple character-based chunking
  return chunkByCharacters(text, sourceId, finalConfig.chunkSize, finalConfig.overlapSize, 0, 0, sourceTitle);
}

/**
 * Get chunking statistics for a text
 */
export function getChunkingStats(text: string, config: Partial<ChunkingConfig> = {}) {
  const finalConfig: ChunkingConfig = { ...DEFAULT_CONFIG, ...config };
  const estimatedChunks = Math.ceil(text.length / (finalConfig.chunkSize - finalConfig.overlapSize));

  return {
    textLength: text.length,
    estimatedChunks,
    chunkSize: finalConfig.chunkSize,
    overlapSize: finalConfig.overlapSize,
  };
}
