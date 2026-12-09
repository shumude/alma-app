import { File, Paths } from 'expo-file-system';
import { ContentId } from '../utils/crypto';

export interface ContentEntry {
  contentId: ContentId;
  localPath: string;
  mimeType?: string;
  size: number;
  createdAt: string;
  lastAccessedAt: string;
  metadata?: Record<string, any>;
}

export interface ContentManifest {
  version: string;
  entries: Record<ContentId, ContentEntry>;
  createdAt: string;
  updatedAt: string;
}

/**
 * Manages the mapping between content IDs and local file paths
 * This enables content-addressable storage with deduplication
 */
export class ContentManifestService {
  private manifestPath: string;
  private manifest: ContentManifest | null = null;
  private isLoaded = false;

  constructor() {
    this.manifestPath = `${Paths.document.uri}content-manifest.json`;
  }

  /**
   * Initialize and load the manifest
   */
  async initialize(): Promise<void> {
    if (this.isLoaded) return;

    try {
      const file = new File(this.manifestPath);

      if (file.exists) {
        const manifestContent = await file.text();
        this.manifest = JSON.parse(manifestContent);
        console.log(`📋 Loaded content manifest with ${Object.keys(this.manifest!.entries).length} entries`);
      } else {
        // Create new manifest
        this.manifest = {
          version: '1.0.0',
          entries: {},
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString()
        };
        await this.saveManifest();
        console.log('📋 Created new content manifest');
      }

      this.isLoaded = true;
    } catch (error) {
      console.error('Failed to initialize content manifest:', error);
      // Create empty manifest as fallback
      this.manifest = {
        version: '1.0.0',
        entries: {},
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      this.isLoaded = true;
    }
  }

  /**
   * Save the manifest to disk
   */
  private async saveManifest(): Promise<void> {
    if (!this.manifest) return;

    try {
      this.manifest.updatedAt = new Date().toISOString();
      const file = new File(this.manifestPath);
      await file.write(JSON.stringify(this.manifest, null, 2));
    } catch (error) {
      console.error('Failed to save content manifest:', error);
      throw error;
    }
  }

  /**
   * Add or update a content entry
   */
  async addEntry(contentId: ContentId, localPath: string, options: {
    mimeType?: string;
    size?: number;
    metadata?: Record<string, any>;
  } = {}): Promise<void> {
    await this.initialize();

    const now = new Date().toISOString();
    let size = options.size;

    // Get file size if not provided
    if (!size) {
      try {
        const file = new File(localPath);
        size = file.size ?? 0;
      } catch {
        size = 0;
      }
    }

    const entry: ContentEntry = {
      contentId,
      localPath,
      mimeType: options.mimeType,
      size,
      createdAt: this.manifest!.entries[contentId]?.createdAt || now,
      lastAccessedAt: now,
      metadata: options.metadata
    };

    this.manifest!.entries[contentId] = entry;
    await this.saveManifest();

    console.log(`📋 Added content entry: ${contentId.substring(0, 16)}...`);
  }

  /**
   * Get a content entry by ID
   */
  async getEntry(contentId: ContentId): Promise<ContentEntry | null> {
    await this.initialize();

    const entry = this.manifest!.entries[contentId];
    if (entry) {
      // Update last accessed time
      entry.lastAccessedAt = new Date().toISOString();
      await this.saveManifest();
      return entry;
    }

    return null;
  }

  /**
   * Get the local path for a content ID
   */
  async getPath(contentId: ContentId): Promise<string | null> {
    const entry = await this.getEntry(contentId);
    return entry?.localPath || null;
  }

  /**
   * Check if content exists in the manifest
   */
  async hasContent(contentId: ContentId): Promise<boolean> {
    await this.initialize();
    return contentId in this.manifest!.entries;
  }

  /**
   * Remove a content entry
   */
  async removeEntry(contentId: ContentId): Promise<void> {
    await this.initialize();

    if (contentId in this.manifest!.entries) {
      delete this.manifest!.entries[contentId];
      await this.saveManifest();
      console.log(`📋 Removed content entry: ${contentId.substring(0, 16)}...`);
    }
  }

  /**
   * Get all entries
   */
  async getAllEntries(): Promise<ContentEntry[]> {
    await this.initialize();
    return Object.values(this.manifest!.entries);
  }

  /**
   * Get entries by mime type
   */
  async getEntriesByType(mimeType: string): Promise<ContentEntry[]> {
    const allEntries = await this.getAllEntries();
    return allEntries.filter(entry => entry.mimeType === mimeType);
  }

  /**
   * Clean up entries for files that no longer exist
   */
  async cleanup(): Promise<number> {
    await this.initialize();

    let cleanedCount = 0;
    const entries = Object.entries(this.manifest!.entries);

    for (const [contentId, entry] of entries) {
      try {
        const file = new File(entry.localPath);
        if (!file.exists) {
          delete this.manifest!.entries[contentId];
          cleanedCount++;
        }
      } catch (error) {
        // File doesn't exist or can't be accessed
        delete this.manifest!.entries[contentId];
        cleanedCount++;
      }
    }

    if (cleanedCount > 0) {
      await this.saveManifest();
      console.log(`📋 Cleaned up ${cleanedCount} orphaned content entries`);
    }

    return cleanedCount;
  }

  /**
   * Get manifest statistics
   */
  async getStats(): Promise<{
    totalEntries: number;
    totalSize: number;
    oldestEntry: string | null;
    newestEntry: string | null;
  }> {
    const entries = await this.getAllEntries();

    let totalSize = 0;
    let oldestDate = new Date();
    let newestDate = new Date(0);
    let oldestEntry: string | null = null;
    let newestEntry: string | null = null;

    for (const entry of entries) {
      totalSize += entry.size;
      
      const createdAt = new Date(entry.createdAt);
      if (createdAt < oldestDate) {
        oldestDate = createdAt;
        oldestEntry = entry.contentId;
      }
      if (createdAt > newestDate) {
        newestDate = createdAt;
        newestEntry = entry.contentId;
      }
    }

    return {
      totalEntries: entries.length,
      totalSize,
      oldestEntry,
      newestEntry
    };
  }

  /**
   * Find duplicate content (same size, different IDs - shouldn't happen but good for debugging)
   */
  async findPotentialDuplicates(): Promise<ContentEntry[][]> {
    const entries = await this.getAllEntries();
    const sizeGroups = new Map<number, ContentEntry[]>();

    // Group by size
    for (const entry of entries) {
      if (!sizeGroups.has(entry.size)) {
        sizeGroups.set(entry.size, []);
      }
      sizeGroups.get(entry.size)!.push(entry);
    }

    // Return groups with more than one entry
    return Array.from(sizeGroups.values()).filter(group => group.length > 1);
  }

  /**
   * Export manifest for backup
   */
  async exportManifest(): Promise<ContentManifest> {
    await this.initialize();
    return JSON.parse(JSON.stringify(this.manifest!));
  }

  /**
   * Import manifest from backup (merge with existing)
   */
  async importManifest(importedManifest: ContentManifest): Promise<number> {
    await this.initialize();

    let importedCount = 0;
    
    for (const [contentId, entry] of Object.entries(importedManifest.entries)) {
      // Only import if we don't already have this content
      if (!(contentId in this.manifest!.entries)) {
        this.manifest!.entries[contentId] = entry;
        importedCount++;
      }
    }

    if (importedCount > 0) {
      await this.saveManifest();
      console.log(`📋 Imported ${importedCount} new content entries`);
    }

    return importedCount;
  }
}

// Export singleton instance
export const contentManifest = new ContentManifestService();