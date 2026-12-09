import { File, Directory, Paths, FileSystem } from 'expo-file-system';
import { ContentId, hashContent, hashFile, isValidContentId, shortContentId, isTempContentId } from '../utils/crypto';
import { contentManifest, ContentEntry } from './contentManifest';

export interface StoredContent {
  contentId: ContentId;
  path: string;
  mimeType?: string;
  size: number;
  createdAt: string;
}

export interface StoreContentOptions {
  mimeType?: string;
  metadata?: Record<string, any>;
  filename?: string;
}

export interface RetrieveContentOptions {
  updateAccessTime?: boolean;
}

/**
 * Content-addressable storage service
 * Stores content by hash-based IDs, enabling deduplication and immutable references
 */
export class ContentStorageService {
  private contentDir: string;
  private isInitialized = false;

  constructor() {
    this.contentDir = `${Paths.document.uri}content/`;
  }

  /**
   * Initialize the storage service
   */
  async initialize(): Promise<void> {
    if (this.isInitialized) return;

    try {
      // Ensure content directory exists
      const dir = new Directory(this.contentDir);
      if (!dir.exists) {
        await dir.create();
        console.log('📦 Created content storage directory');
      }

      // Initialize manifest
      await contentManifest.initialize();

      // Perform cleanup of orphaned entries on initialization
      // This helps recover from corrupted states where files are missing
      setTimeout(async () => {
        try {
          await this.cleanup();
        } catch (error) {
          console.warn('⚠️ Background cleanup failed:', error);
        }
      }, 1000); // Run cleanup after 1 second to avoid blocking initialization

      this.isInitialized = true;
      console.log('📦 Content storage service initialized');
    } catch (error) {
      console.error('Failed to initialize content storage:', error);
      throw error;
    }
  }

  /**
   * Store text content and return content ID
   */
  async storeText(content: string, options: StoreContentOptions = {}): Promise<StoredContent> {
    await this.initialize();

    // Generate content hash
    const { contentId } = await hashContent(content);

    // Check if we already have this content
    const existingEntry = await contentManifest.getEntry(contentId);
    if (existingEntry) {
      console.log(`📦 Content already exists: ${shortContentId(contentId)}`);
      return {
        contentId,
        path: existingEntry.localPath,
        mimeType: existingEntry.mimeType,
        size: existingEntry.size,
        createdAt: existingEntry.createdAt
      };
    }

    // Generate storage path - append .txt to contentId for filename
    const contentIdWithExt = `${contentId}.txt`;
    const filename = options.filename || contentIdWithExt;
    const localPath = `${this.contentDir}${filename}`;

    try {
      // Write content to file
      const file = new File(localPath);
      await file.write(content);

      // Add to manifest with contentId that includes extension
      try {
        await contentManifest.addEntry(contentIdWithExt, localPath, {
          mimeType: options.mimeType || 'text/plain',
          size: new Blob([content]).size, // Approximate size
          metadata: options.metadata
        });
      } catch (manifestError) {
        console.error('Failed to add entry to manifest, but file was written:', manifestError);
        // Don't throw - file was successfully written, just manifest update failed
        // This can be recovered later with a manifest repair
      }

      const result: StoredContent = {
        contentId: contentIdWithExt, // Return contentId with extension
        path: localPath,
        mimeType: options.mimeType || 'text/plain',
        size: new Blob([content]).size,
        createdAt: new Date().toISOString()
      };

      console.log(`📦 Stored text content: ${shortContentId(contentIdWithExt)} (${result.size} bytes)`);
      return result;

    } catch (error) {
      console.error('Failed to store text content:', error);
      throw new Error(`Failed to store content: ${error}`);
    }
  }

  /**
   * Store file content and return content ID
   */
  async storeFile(sourceUri: string, options: StoreContentOptions = {}): Promise<StoredContent> {
    await this.initialize();

    let contentIdWithExt: string = '';
    let localPath: string = '';

    try {
      // Read file to calculate hash
      const sourceFile = new File(sourceUri);
      const content = await sourceFile.base64();

      // Generate content hash from the file content
      const { contentId } = await hashContent(content);

      // Extract extension first to create contentId with extension
      const sourceFileName = sourceUri.split('/').pop() || 'file';
      const extension = sourceFileName.includes('.') ? sourceFileName.split('.').pop() : '';
      contentIdWithExt = extension ? `${contentId}.${extension}` : contentId;

      // Check if we already have this content (using contentId with extension)
      const existingEntry = await contentManifest.getEntry(contentIdWithExt);
      if (existingEntry) {
        // Verify the existing file actually exists
        try {
          const existingFile = new File(existingEntry.localPath);
          if (existingFile.exists) {
            console.log(`📦 Duplicate file detected in manifest: ${shortContentId(contentIdWithExt)}`);
            // Throw error to show alert instead of silently returning
            throw new Error(`DUPLICATE_FILE:${contentIdWithExt}:${existingEntry.localPath.split('/').pop()}`);
          } else {
            console.warn(`⚠️ Existing entry points to missing file, will re-store: ${existingEntry.localPath}`);
            // File is missing, remove the stale entry and continue with storing
            await contentManifest.removeEntry(contentIdWithExt);
          }
        } catch (error) {
          console.warn(`⚠️ Error checking existing file, will re-store:`, error);
          // Error checking file, remove the stale entry and continue with storing
          await contentManifest.removeEntry(contentIdWithExt);
        }
      }

      // Generate storage path
      const filename = options.filename || contentIdWithExt;
      localPath = `${this.contentDir}${filename}`;

      // Copy file to content storage
      const srcFile = new File(sourceUri);
      const dstFile = new File(localPath);
      await srcFile.copy(dstFile);

      // Get file size
      const size = dstFile.size ?? 0;

      // Determine MIME type
      const mimeType = options.mimeType || this.getMimeTypeFromExtension(extension || '');

      // Add to manifest with contentId that includes extension
      await contentManifest.addEntry(contentIdWithExt, localPath, {
        mimeType,
        size,
        metadata: options.metadata
      });

      const result: StoredContent = {
        contentId: contentIdWithExt, // Return contentId with extension
        path: localPath,
        mimeType,
        size,
        createdAt: new Date().toISOString()
      };

      console.log(`📦 Stored file content: ${shortContentId(contentIdWithExt)} (${size} bytes)`);
      return result;

    } catch (error) {
      console.error('Failed to store file content:', error);

      // Check if this is a duplicate file error (from manifest check or file copy)
      const errorMessage = error instanceof Error ? error.message : String(error);
      if (errorMessage.startsWith('DUPLICATE_FILE:')) {
        // Re-throw duplicate errors as-is so handlers can catch them
        throw error;
      }

      if (errorMessage.includes('already exists') && contentIdWithExt && localPath) {
        console.log(`📦 Duplicate file detected on disk: ${contentIdWithExt}`);
        // Always throw duplicate error for user to handle the choice
        throw new Error(`DUPLICATE_FILE:${contentIdWithExt}:${localPath.split('/').pop()}`);
      }

      throw new Error(`Failed to store file: ${error}`);
    }
  }

  /**
   * Recover a duplicate file by ensuring manifest entry exists
   * Call this when handling a duplicate to ensure content is properly registered
   */
  async recoverDuplicateFile(contentId: ContentId, filePath: string): Promise<StoredContent | null> {
    try {
      console.log(`📦 Attempting to recover duplicate file: ${contentId}`);

      const file = new File(filePath);
      if (!file.exists) {
        console.warn(`⚠️ File does not exist at path: ${filePath}`);
        return null;
      }

      const size = file.size ?? 0;
      const dotIndex = contentId.lastIndexOf('.');
      const extension = dotIndex !== -1 ? contentId.substring(dotIndex + 1) : '';
      const mimeType = this.getMimeTypeFromExtension(extension || '');

      console.log(`📦 File exists, ensuring manifest entry for: ${contentId}`);

      // Try to add to manifest
      try {
        await contentManifest.addEntry(contentId, filePath, {
          mimeType,
          size,
          metadata: {},
        });
        console.log(`✅ Manifest entry recovered/created for: ${contentId}`);
      } catch (manifestErr) {
        console.warn(`⚠️ Could not add to manifest:`, manifestErr);
      }

      return {
        contentId,
        path: filePath,
        mimeType,
        size,
        createdAt: new Date().toISOString(),
      };
    } catch (error) {
      console.error(`❌ Failed to recover duplicate file:`, error);
      return null;
    }
  }

  /**
   * Retrieve content by ID
   */
  async retrieveText(contentId: ContentId, options: RetrieveContentOptions = {}): Promise<string> {
    await this.initialize();

    if (!isValidContentId(contentId)) {
      throw new Error(`Invalid content ID: ${contentId}`);
    }

    const entry = await contentManifest.getEntry(contentId);
    if (!entry) {
      throw new Error(`Content not found: ${shortContentId(contentId)}`);
    }

    try {
      // Check if file exists
      const file = new File(entry.localPath);
      if (!file.exists) {
        // Clean up orphaned entry
        await contentManifest.removeEntry(contentId);
        throw new Error(`Content file missing: ${shortContentId(contentId)}`);
      }

      // Read content
      const content = await file.text();

      console.log(`📦 Retrieved text content: ${shortContentId(contentId)} (${content.length} chars)`);
      return content;

    } catch (error) {
      console.error(`Failed to retrieve content ${shortContentId(contentId)}:`, error);
      throw error;
    }
  }

  /**
   * Get content metadata without loading the content
   */
  async getContentInfo(contentId: ContentId): Promise<StoredContent | null> {
    await this.initialize();

    const entry = await contentManifest.getEntry(contentId);
    if (!entry) return null;

    return {
      contentId: entry.contentId,
      path: entry.localPath,
      mimeType: entry.mimeType,
      size: entry.size,
      createdAt: entry.createdAt
    };
  }

  /**
   * Check if content exists
   */
  async hasContent(contentId: ContentId): Promise<boolean> {
    await this.initialize();
    return await contentManifest.hasContent(contentId);
  }

  /**
   * Delete content by ID
   */
  async deleteContent(contentId: ContentId): Promise<boolean> {
    await this.initialize();

    const entry = await contentManifest.getEntry(contentId);
    if (!entry) return false;

    try {
      // Delete physical file
      const file = new File(entry.localPath);
      if (file.exists) {
        await file.delete();
      }

      // Remove from manifest
      await contentManifest.removeEntry(contentId);

      console.log(`📦 Deleted content: ${shortContentId(contentId)}`);
      return true;

    } catch (error) {
      console.error(`Failed to delete content ${shortContentId(contentId)}:`, error);
      return false;
    }
  }

  /**
   * List all stored content
   */
  async listContent(): Promise<StoredContent[]> {
    await this.initialize();

    const entries = await contentManifest.getAllEntries();
    return entries.map(entry => ({
      contentId: entry.contentId,
      path: entry.localPath,
      mimeType: entry.mimeType,
      size: entry.size,
      createdAt: entry.createdAt
    }));
  }

  /**
   * Get storage statistics
   */
  async getStats(): Promise<{
    totalContent: number;
    totalSize: number;
    textContent: number;
    audioContent: number;
    otherContent: number;
  }> {
    const stats = await contentManifest.getStats();
    const entries = await contentManifest.getAllEntries();

    let textContent = 0;
    let audioContent = 0;
    let otherContent = 0;

    for (const entry of entries) {
      const mimeType = entry.mimeType || '';
      if (mimeType.startsWith('text/')) {
        textContent++;
      } else if (mimeType.startsWith('audio/')) {
        audioContent++;
      } else {
        otherContent++;
      }
    }

    return {
      totalContent: stats.totalEntries,
      totalSize: stats.totalSize,
      textContent,
      audioContent,
      otherContent
    };
  }

  /**
   * Clean up orphaned files and entries
   */
  async cleanup(): Promise<{ removedEntries: number; removedFiles: number }> {
    await this.initialize();

    // Clean up manifest entries for missing files
    const removedEntries = await contentManifest.cleanup();

    // Clean up files in content directory that aren't in manifest
    let removedFiles = 0;
    try {
      const contentDirectory = new Directory(this.contentDir);
      const allFileObjects = contentDirectory.list();
      const allEntries = await contentManifest.getAllEntries();
      const manifestPaths = new Set(allEntries.map(e => e.localPath.split('/').pop()));

      for (const fileObj of allFileObjects) {
        // Get filename from the uri (e.g., "file:///path/to/filename" -> "filename")
        const filename = fileObj.uri.split('/').pop() || '';
        if (!manifestPaths.has(filename)) {
          try {
            // fileObj is already a File or Directory instance
            if (fileObj instanceof File) {
              await fileObj.delete();
            }
            removedFiles++;
            console.log(`📦 Removed orphaned file: ${filename}`);
          } catch (error) {
            console.warn(`Failed to remove orphaned file ${filename}:`, error);
          }
        }
      }
    } catch (error) {
      console.warn('Failed to clean up orphaned files:', error);
    }

    if (removedEntries > 0 || removedFiles > 0) {
      console.log(`📦 Cleanup completed: ${removedEntries} entries, ${removedFiles} files removed`);
    }

    return { removedEntries, removedFiles };
  }

  /**
   * Get MIME type from file extension
   */
  private getMimeTypeFromExtension(extension: string): string {
    const mimeTypes: Record<string, string> = {
      'txt': 'text/plain',
      'md': 'text/markdown',
      'json': 'application/json',
      'mp3': 'audio/mpeg',
      'm4a': 'audio/mp4',
      'wav': 'audio/wav',
      'aac': 'audio/aac',
      'ogg': 'audio/ogg',
      'pdf': 'application/pdf',
      'jpg': 'image/jpeg',
      'jpeg': 'image/jpeg',
      'png': 'image/png',
      'gif': 'image/gif',
      'mp4': 'video/mp4',
      'mov': 'video/quicktime'
    };

    return mimeTypes[(extension || '').toLowerCase()] || 'application/octet-stream';
  }

  /**
   * Migrate existing path-based content to content-addressable storage
   */
  async migrateFromPath(oldPath: string, mimeType?: string): Promise<ContentId | null> {
    await this.initialize();

    try {
      const file = new File(oldPath);
      if (!file.exists) {
        console.warn(`Migration source file not found: ${oldPath}`);
        return null;
      }

      // Store the file content
      const storedContent = await this.storeFile(oldPath, { mimeType });

      console.log(`📦 Migrated ${oldPath} → ${shortContentId(storedContent.contentId)}`);
      return storedContent.contentId;

    } catch (error) {
      console.error(`Failed to migrate ${oldPath}:`, error);
      return null;
    }
  }
}

// Export singleton instance
export const contentStorage = new ContentStorageService();