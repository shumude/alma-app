import React from 'react';
import { SummaryNode } from '../types';

export interface BaseContentBlock {
  id: string;
  type: 'text' | 'outline' | 'annotation' | 'notes';
  createdAt: string;
}

export interface TextBlock extends BaseContentBlock {
  type: 'text';
  content: string;
}

export interface OutlineBlock extends BaseContentBlock {
  type: 'outline';
  title?: string;
  nodes: SummaryNode[];
  depthLevel: number;
  expandedNodes: Set<string>;
  expandedBullets: Set<string>;
  expandedSubBullets: Set<string>;
  aiExpandedBullets: Map<string, SummaryNode[]>;
  aiExpandedSubBullets: Map<string, SummaryNode[]>;
  loadingNodes: Set<string>;
  loadingAiBullets: Set<string>;
  loadingAiSubBullets: Set<string>;
}

export interface AnnotationBlock extends BaseContentBlock {
  type: 'annotation';
  referenceText: string; // First 10 words for display
  fullReferenceText: string; // Complete selected text
  startPosition: number; // Character position in source
  endPosition: number; // Character position in source
  annotationId: string; // Unique ID to differentiate identical text
  content: string; // User's note
}

export interface NotesBlock extends BaseContentBlock {
  type: 'notes';
  content: string; // Plain text with LaTeX formatting
  depthLevel: number;
  collapsed?: boolean; // Whether the notes content is collapsed
}

export type ContentBlock = TextBlock | OutlineBlock | AnnotationBlock | NotesBlock;

export interface DocumentContent {
  blocks: ContentBlock[];
  lastModified: string;
}

// Utility functions for ContentBlock operations
export const createTextBlock = (content: string = ''): TextBlock => ({
  id: `text-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
  type: 'text',
  content,
  createdAt: new Date().toISOString(),
});

export const createOutlineBlock = (nodes: SummaryNode[] = []): OutlineBlock => ({
  id: `outline-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
  type: 'outline',
  nodes,
  depthLevel: 2,
  expandedNodes: new Set(),
  expandedBullets: new Set(),
  expandedSubBullets: new Set(),
  aiExpandedBullets: new Map(),
  aiExpandedSubBullets: new Map(),
  loadingNodes: new Set(),
  loadingAiBullets: new Set(),
  loadingAiSubBullets: new Set(),
  createdAt: new Date().toISOString(),
});

export const createAnnotationBlock = (
  referenceText: string,
  fullReferenceText: string,
  startPosition: number,
  endPosition: number,
  content: string = '',
  options?: {
    annotationId?: string;
    blockId?: string;
    createdAt?: string;
  }
): AnnotationBlock => {
  const timestamp = Date.now();
  const randomSuffix = Math.random().toString(36).substr(2, 9);
  const generatedBlockId = options?.blockId ?? `annotation-${timestamp}-${randomSuffix}`;
  const generatedAnnotationId = options?.annotationId ?? `annotation-${timestamp}-${randomSuffix}-ref`;

  return {
    id: generatedBlockId,
    type: 'annotation',
    referenceText,
    fullReferenceText,
    startPosition,
    endPosition,
    annotationId: generatedAnnotationId,
    content,
    createdAt: options?.createdAt ?? new Date().toISOString(),
  };
};

export const createNotesBlock = (content: string = '', depthLevel: number = 2): NotesBlock => ({
  id: `notes-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
  type: 'notes',
  content,
  depthLevel,
  createdAt: new Date().toISOString(),
});

export const createEmptyDocument = (): DocumentContent => ({
  blocks: [createTextBlock()],
  lastModified: new Date().toISOString(),
});

// Serialization helpers for persistent storage
export const serializeDocument = (document: DocumentContent): string => {
  // Convert Sets and Maps to arrays for JSON serialization
  const serializable = {
    ...document,
    blocks: document.blocks.map(block => {
      if (block.type === 'outline') {
        return {
          ...block,
          expandedNodes: Array.from(block.expandedNodes),
          expandedBullets: Array.from(block.expandedBullets),
          expandedSubBullets: Array.from(block.expandedSubBullets),
          aiExpandedBullets: Array.from(block.aiExpandedBullets.entries()),
          aiExpandedSubBullets: Array.from(block.aiExpandedSubBullets.entries()),
          loadingNodes: Array.from(block.loadingNodes),
          loadingAiBullets: Array.from(block.loadingAiBullets),
          loadingAiSubBullets: Array.from(block.loadingAiSubBullets),
        };
      }
      return block;
    }),
  };

  return JSON.stringify(serializable, null, 2);
};

export const deserializeDocument = (serialized: string): DocumentContent => {
  try {
    const parsed = JSON.parse(serialized);

    // Convert arrays back to Sets and Maps
    const document: DocumentContent = {
      ...parsed,
      blocks: parsed.blocks.map((block: any) => {
        if (block.type === 'outline') {
          return {
            ...block,
            expandedNodes: new Set(block.expandedNodes || []),
            expandedBullets: new Set(block.expandedBullets || []),
            expandedSubBullets: new Set(block.expandedSubBullets || []),
            aiExpandedBullets: new Map(block.aiExpandedBullets || []),
            aiExpandedSubBullets: new Map(block.aiExpandedSubBullets || []),
            loadingNodes: new Set(block.loadingNodes || []),
            loadingAiBullets: new Set(block.loadingAiBullets || []),
            loadingAiSubBullets: new Set(block.loadingAiSubBullets || []),
          };
        }
        return block;
      }),
    };

    return document;
  } catch (error) {
    console.warn('Failed to deserialize document, returning empty document:', error);
    return createEmptyDocument();
  }
};

// Block manipulation helpers
export const insertBlockAfter = (
  document: DocumentContent,
  afterBlockId: string,
  newBlock: ContentBlock
): DocumentContent => {
  const afterIndex = document.blocks.findIndex(block => block.id === afterBlockId);
  if (afterIndex === -1) {
    // If block not found, append to end
    return {
      ...document,
      blocks: [...document.blocks, newBlock],
      lastModified: new Date().toISOString(),
    };
  }

  const newBlocks = [...document.blocks];
  newBlocks.splice(afterIndex + 1, 0, newBlock);

  return {
    ...document,
    blocks: newBlocks,
    lastModified: new Date().toISOString(),
  };
};

export const removeBlock = (
  document: DocumentContent,
  blockId: string
): DocumentContent => {
  return {
    ...document,
    blocks: document.blocks.filter(block => block.id !== blockId),
    lastModified: new Date().toISOString(),
  };
};

export const updateBlock = (
  document: DocumentContent,
  blockId: string,
  updates: Partial<ContentBlock>
): DocumentContent => {
  return {
    ...document,
    blocks: document.blocks.map(block =>
      block.id === blockId ? { ...block, ...updates } : block
    ),
    lastModified: new Date().toISOString(),
  };
};

export const moveBlock = (
  document: DocumentContent,
  blockId: string,
  newIndex: number
): DocumentContent => {
  const oldIndex = document.blocks.findIndex(block => block.id === blockId);
  if (oldIndex === -1) return document;

  const newBlocks = [...document.blocks];
  const [movedBlock] = newBlocks.splice(oldIndex, 1);
  newBlocks.splice(newIndex, 0, movedBlock);

  return {
    ...document,
    blocks: newBlocks,
    lastModified: new Date().toISOString(),
  };
};
