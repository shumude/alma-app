/**
 * RAG (Retrieval-Augmented Generation) Types
 *
 * Types for implementing RAG-lite Q&A with chunking and BM25 retrieval
 */

export interface Chunk {
  /** Unique identifier for the chunk */
  id: string;
  /** The source ID this chunk belongs to */
  sourceId: string;
  /** The text content of the chunk */
  text: string;
  /** Starting character position in the original source */
  startChar: number;
  /** Ending character position in the original source */
  endChar: number;
  /** Chunk index within the source (0-based) */
  index: number;
  /** Optional title of the source for context */
  sourceTitle?: string;
  /** Timestamp when chunk was created */
  createdAt: Date;
}

export interface Citation {
  /** Reference to the chunk ID */
  chunkId: string;
  /** Starting character position in source */
  startChar: number;
  /** Ending character position in source */
  endChar: number;
  /** Excerpt of the cited text */
  text: string;
  /** Source title for display */
  sourceTitle?: string;
  /** Relevance score from search (0-1) */
  score?: number;
}

export interface SearchResult {
  /** The matched chunk */
  chunk: Chunk;
  /** Relevance score from BM25 */
  score: number;
  /** Match details (terms, positions, etc.) */
  match?: {
    [field: string]: string[];
  };
}

export interface RAGContext {
  /** The user's question/query */
  question: string;
  /** Retrieved chunks used as context */
  chunks: Chunk[];
  /** Total character count of context */
  contextLength: number;
  /** Whether entire source was used (< 2k chars) */
  usedFullSource: boolean;
  /** Retrieval method used */
  retrievalMethod: 'full_source' | 'bm25';
}

export interface ChunkingConfig {
  /** Target chunk size in characters (default: 4000) */
  chunkSize: number;
  /** Overlap between chunks in characters (default: 150) */
  overlapSize: number;
  /** Minimum chunk size to avoid tiny fragments (default: 500) */
  minChunkSize: number;
  /** Whether to respect sentence boundaries (default: true) */
  respectSentences: boolean;
}

export interface ChunkIndex {
  /** Source ID this index belongs to */
  sourceId: string;
  /** All chunks for this source */
  chunks: Chunk[];
  /** Timestamp when index was created */
  createdAt: Date;
  /** Source metadata */
  metadata: {
    title: string;
    totalLength: number;
    chunkCount: number;
  };
}
