/**
 * RAG Search Service
 *
 * Provides BM25-based retrieval using MiniSearch for efficient context selection.
 * Manages chunk indices and provides search functionality for Q&A.
 */

import MiniSearch from 'minisearch';
import { Chunk, SearchResult, RAGContext, ChunkIndex } from '../types/rag';
import { chunkText, getChunkingStats } from './chunker';

// Threshold for using full source vs retrieval (2000 characters)
const FULL_SOURCE_THRESHOLD = 2000;

// Default number of chunks to retrieve
const DEFAULT_TOP_K = 4;

// Maximum context length (characters)
// Cloud API: 12000 chars (~3000 tokens) - can handle larger context
// Apple FM: 8000 chars (~2000 tokens) - limited by 4096 token window
const MAX_CONTEXT_LENGTH = 12000;  // Default for cloud API
const MAX_CONTEXT_LENGTH_APPLE_FM = 8000;  // For on-device model

/**
 * RAG Search Manager
 * Handles indexing and retrieval for a single source
 */
export class RAGSearchManager {
  private miniSearch: MiniSearch<Chunk>;
  private chunks: Chunk[] = [];
  private sourceId: string;
  private sourceTitle: string;

  constructor(sourceId: string, sourceTitle: string = '') {
    this.sourceId = sourceId;
    this.sourceTitle = sourceTitle;

    // Configure MiniSearch with BM25 scoring
    this.miniSearch = new MiniSearch<Chunk>({
      fields: ['text', 'sourceTitle'], // Fields to index
      storeFields: ['id', 'sourceId', 'text', 'startChar', 'endChar', 'index', 'sourceTitle'], // Fields to store
      searchOptions: {
        boost: { sourceTitle: 2 }, // Boost title matches
        fuzzy: 0.2, // Allow some typos
        prefix: true, // Enable prefix search
      },
    });
  }

  /**
   * Index a source by chunking and adding to MiniSearch
   */
  async indexSource(text: string, sourceTitle?: string): Promise<ChunkIndex> {
    const title = sourceTitle || this.sourceTitle;

    // Clear any existing index first
    this.miniSearch.removeAll();

    // Chunk the text
    this.chunks = chunkText(text, this.sourceId, title);

    // Add chunks to MiniSearch index
    await this.miniSearch.addAllAsync(this.chunks);

    // Return index metadata
    return {
      sourceId: this.sourceId,
      chunks: this.chunks,
      createdAt: new Date(),
      metadata: {
        title,
        totalLength: text.length,
        chunkCount: this.chunks.length,
      },
    };
  }

  /**
   * Load pre-chunked data into the index
   */
  async loadIndex(chunkIndex: ChunkIndex): Promise<void> {
    this.chunks = chunkIndex.chunks;

    // Clear existing index first to avoid duplicates
    this.miniSearch.removeAll();

    await this.miniSearch.addAllAsync(this.chunks);
  }

  /**
   * Search for relevant chunks using BM25
   */
  search(query: string, topK: number = DEFAULT_TOP_K): SearchResult[] {
    const results = this.miniSearch.search(query, {
      boost: { sourceTitle: 2 },
      fuzzy: 0.2,
      prefix: true,
    });

    return results.slice(0, topK).map(result => ({
      chunk: {
        id: result.id,
        sourceId: result.sourceId,
        text: result.text,
        startChar: result.startChar,
        endChar: result.endChar,
        index: result.index,
        sourceTitle: result.sourceTitle,
        createdAt: new Date(), // Note: original date not stored in search result
      },
      score: result.score,
      match: result.match,
    }));
  }

  /**
   * Get all chunks (for full source context)
   */
  getAllChunks(): Chunk[] {
    return this.chunks;
  }

  /**
   * Get chunk by ID
   */
  getChunkById(chunkId: string): Chunk | undefined {
    return this.chunks.find(c => c.id === chunkId);
  }

  /**
   * Get index for serialization/caching
   */
  getIndex(): ChunkIndex {
    return {
      sourceId: this.sourceId,
      chunks: this.chunks,
      createdAt: new Date(),
      metadata: {
        title: this.sourceTitle,
        totalLength: this.chunks.reduce((sum, c) => sum + c.text.length, 0),
        chunkCount: this.chunks.length,
      },
    };
  }

  /**
   * Clear the index
   */
  clear(): void {
    this.miniSearch.removeAll();
    this.chunks = [];
  }
}

/**
 * Global manager for multiple sources
 */
class RAGService {
  private managers: Map<string, RAGSearchManager> = new Map();

  /**
   * Get or create a manager for a source
   */
  private getManager(sourceId: string, sourceTitle: string = ''): RAGSearchManager {
    if (!this.managers.has(sourceId)) {
      this.managers.set(sourceId, new RAGSearchManager(sourceId, sourceTitle));
    }
    return this.managers.get(sourceId)!;
  }

  /**
   * Index a source
   */
  async indexSource(
    sourceId: string,
    text: string,
    sourceTitle: string = ''
  ): Promise<ChunkIndex> {
    const manager = this.getManager(sourceId, sourceTitle);
    return await manager.indexSource(text, sourceTitle);
  }

  /**
   * Load a pre-built index
   */
  async loadIndex(chunkIndex: ChunkIndex): Promise<void> {
    const manager = this.getManager(chunkIndex.sourceId, chunkIndex.metadata.title);
    await manager.loadIndex(chunkIndex);
  }

  /**
   * Prepare context for Q&A using RAG
   *
   * If source is small (<2k chars), returns full text.
   * Otherwise, uses BM25 retrieval to get top-k relevant chunks.
   */
  async prepareContext(
    sourceId: string,
    question: string,
    fullText?: string,
    options?: {
      topK?: number;
      maxContextLength?: number;
    }
  ): Promise<RAGContext> {
    const topK = options?.topK || DEFAULT_TOP_K;
    const maxContextLength = options?.maxContextLength || MAX_CONTEXT_LENGTH;

    const manager = this.managers.get(sourceId);

    // If no index exists and full text provided, create index on-the-fly
    if (!manager && fullText) {
      await this.indexSource(sourceId, fullText);
    }

    const activeManager = this.managers.get(sourceId);
    if (!activeManager) {
      throw new Error(`No index found for source: ${sourceId}`);
    }

    const allChunks = activeManager.getAllChunks();
    const totalLength = allChunks.reduce((sum, c) => sum + c.text.length, 0);

    // Use full source if it's small enough AND under max context length
    if (totalLength <= FULL_SOURCE_THRESHOLD || totalLength <= maxContextLength) {
      return {
        question,
        chunks: allChunks,
        contextLength: totalLength,
        usedFullSource: true,
        retrievalMethod: 'full_source',
      };
    }

    // Use BM25 retrieval for larger sources
    const searchResults = activeManager.search(question, topK);
    const retrievedChunks = searchResults.map(r => r.chunk);

    // Smart chunk selection: prioritize highest scoring chunks within context limit
    let contextLength = 0;
    const selectedChunks: Chunk[] = [];

    for (const chunk of retrievedChunks) {
      const chunkLength = chunk.text.length;

      // If adding this chunk would exceed limit, check if we should add a partial chunk
      if (contextLength + chunkLength > maxContextLength) {
        const remainingSpace = maxContextLength - contextLength;

        // Only add partial if we have substantial space (>500 chars) and no chunks yet
        if (remainingSpace > 500 && selectedChunks.length === 0) {
          // Create truncated chunk with ellipsis
          const truncatedChunk = {
            ...chunk,
            text: chunk.text.substring(0, remainingSpace - 20) + '... [truncated]',
          };
          selectedChunks.push(truncatedChunk);
          contextLength += remainingSpace;
        }
        break;
      }

      selectedChunks.push(chunk);
      contextLength += chunkLength;
    }

    return {
      question,
      chunks: selectedChunks,
      contextLength,
      usedFullSource: false,
      retrievalMethod: 'bm25',
    };
  }

  /**
   * Format context chunks into a string for LLM
   */
  formatContextForLLM(ragContext: RAGContext): string {
    if (ragContext.usedFullSource) {
      return ragContext.chunks.map(c => c.text).join('\n\n');
    }

    // Format with chunk markers for better citation
    return ragContext.chunks
      .map(
        (chunk, idx) =>
          `[Chunk ${chunk.index + 1}]\n${chunk.text}\n`
      )
      .join('\n');
  }

  /**
   * Check if a source is indexed
   */
  isIndexed(sourceId: string): boolean {
    return this.managers.has(sourceId);
  }

  /**
   * Get index for a source
   */
  getIndex(sourceId: string): ChunkIndex | null {
    const manager = this.managers.get(sourceId);
    return manager ? manager.getIndex() : null;
  }

  /**
   * Remove index for a source
   */
  removeIndex(sourceId: string): void {
    const manager = this.managers.get(sourceId);
    if (manager) {
      manager.clear();
      this.managers.delete(sourceId);
    }
  }

  /**
   * Clear all indices
   */
  clearAll(): void {
    for (const manager of this.managers.values()) {
      manager.clear();
    }
    this.managers.clear();
  }

  /**
   * Get chunking statistics for a text
   */
  getChunkingStats(text: string) {
    return getChunkingStats(text);
  }
}

// Export context length constants for different models
export { MAX_CONTEXT_LENGTH_APPLE_FM };

// Export singleton instance
export const ragService = new RAGService();
export default ragService;
