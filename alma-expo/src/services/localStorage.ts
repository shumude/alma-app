import { File, Directory, Paths } from 'expo-file-system';
import { Source, Group, SyncStatus, ContentId, SummaryNode } from '../types';
import { v4 as uuidv4 } from 'uuid';
import { contentStorage } from './contentStorage';
import { isValidContentId } from '../utils/crypto';
import { addStorageBreadcrumb, addValidationBreadcrumb } from '../utils/sentryHelpers';

export interface LocalFileInfo {
  path: string;
  size: number;
  exists: boolean;
}

export interface LocalSourceData {
  source: Partial<Source>;
  contentPath?: string;
  audioPath?: string;
}

export interface UploadResult {
  path: string;
  fullUrl: string;
}

export interface ContentUploadResult {
  contentId: ContentId;
  path: string;
  size: number;
  mimeType: string;
}

/**
 * Local storage service for offline-first functionality
 * Manages files and metadata on device storage
 */
export const localStorageService = {
  // Base directories
  get documentsDir() {
    return Paths.document.uri;
  },

  get sourcesDir() {
    return `${this.documentsDir}sources/`;
  },

  get audioDir() {
    return `${this.documentsDir}audio/`;
  },

  get transcriptsDir() {
    return `${this.documentsDir}transcripts/`;
  },

  get metadataDir() {
    return `${this.documentsDir}metadata/`;
  },

  get outlineNodesDir() {
    return `${this.documentsDir}outline-nodes/`;
  },

  get notesDir() {
    return `${this.documentsDir}notes/`;
  },

  get practiceDir() {
    return `${this.documentsDir}practice/`;
  },

  get groupsDir() {
    return `${this.documentsDir}groups/`;
  },

  get ragIndicesDir() {
    return `${this.documentsDir}rag-indices/`;
  },

  /**
   * Initialize local storage directories
   */
  async initialize(): Promise<void> {
    const dirs = [this.sourcesDir, this.audioDir, this.transcriptsDir, this.metadataDir, this.outlineNodesDir, this.notesDir, this.practiceDir, this.groupsDir, this.ragIndicesDir];

    for (const dirPath of dirs) {
      const dir = new Directory(dirPath);
      if (!dir.exists) {
        await dir.create();
      }
    }

    // Initialize content storage
    await contentStorage.initialize();
  },

  // ======== NEW CONTENT-ADDRESSABLE STORAGE METHODS ========

  /**
   * Store text content using content-addressable storage
   */
  async storeTextContent(content: string, mimeType = 'text/plain'): Promise<ContentUploadResult> {
    await this.initialize();
    
    addStorageBreadcrumb('write', 'text_content', true, { size: content.length });
    
    const storedContent = await contentStorage.storeText(content, { mimeType });
    
    return {
      contentId: storedContent.contentId,
      path: storedContent.path,
      size: storedContent.size,
      mimeType: storedContent.mimeType || mimeType
    };
  },

  /**
   * Store audio file using content-addressable storage
   */
  async storeAudioContent(sourceUri: string): Promise<ContentUploadResult> {
    await this.initialize();
    
    const storedContent = await contentStorage.storeFile(sourceUri, { 
      mimeType: 'audio/mp4' // Default for m4a files
    });
    
    return {
      contentId: storedContent.contentId,
      path: storedContent.path,
      size: storedContent.size,
      mimeType: storedContent.mimeType || 'audio/mp4'
    };
  },

  /**
   * Store document file using content-addressable storage
   */
  async storeDocumentContent(sourceUri: string, mimeType?: string): Promise<ContentUploadResult> {
    await this.initialize();

    const storedContent = await contentStorage.storeFile(sourceUri, {
      mimeType: mimeType || 'application/pdf'
    });

    return {
      contentId: storedContent.contentId,
      path: storedContent.path,
      size: storedContent.size,
      mimeType: storedContent.mimeType || mimeType || 'application/pdf'
    };
  },

  /**
   * Store photo file using content-addressable storage
   */
  async storePhotoContent(sourceUri: string, mimeType = 'image/jpeg'): Promise<ContentUploadResult> {
    await this.initialize();

    const storedContent = await contentStorage.storeFile(sourceUri, {
      mimeType
    });

    return {
      contentId: storedContent.contentId,
      path: storedContent.path,
      size: storedContent.size,
      mimeType: storedContent.mimeType || mimeType
    };
  },

  /**
   * Store transcript using content-addressable storage
   */
  async storeTranscriptContent(content: string): Promise<ContentUploadResult> {
    return await this.storeTextContent(content, 'text/plain');
  },

  /**
   * Retrieve content by content ID
   */
  async retrieveContent(contentId: ContentId): Promise<string> {
    await this.initialize();
    
    if (!isValidContentId(contentId)) {
      throw new Error(`Invalid content ID: ${contentId}`);
    }
    
    return await contentStorage.retrieveText(contentId);
  },

  /**
   * Check if content exists by content ID
   */
  async hasContent(contentId: ContentId): Promise<boolean> {
    await this.initialize();
    return await contentStorage.hasContent(contentId);
  },

  /**
   * Delete content by content ID
   */
  async deleteStoredContent(contentId: ContentId): Promise<boolean> {
    await this.initialize();
    return await contentStorage.deleteContent(contentId);
  },

  // ======== UTILITY METHODS ========

  /**
   * Validate source data (no migration needed with clean schema)
   */
  async validateSource(source: Partial<Source>): Promise<Partial<Source>> {
    await this.initialize();

    const updatedSource = { ...source };
    // No migration needed - database schema is clean
    try {
      return source;
    } catch (error) {
      console.error(`Error processing source ${source.id}:`, error);
      return source;
    }
  },

  /**
   * Load content for a source using content_id only
   */
  async loadSourceContent(source: Source): Promise<string> {
    await this.initialize();

    // Try content ID first (new approach)
    if (source.content_id) {
      try {
        return await this.retrieveContent(source.content_id);
      } catch (error) {
        console.warn(`Failed to load content by ID ${source.content_id}, falling back to path:`, error);
      }
    }

    // Fall back to legacy path-based approach
    throw new Error(`No content_id available for source ${source.id}`);
  },

  /**
   * Get content path for audio using audio_content_id only
   */
  async getAudioPath(source: Source): Promise<string | null> {
    await this.initialize();

    // Try content ID first (new approach)
    if (source.audio_content_id) {
      const contentInfo = await contentStorage.getContentInfo(source.audio_content_id);
      if (contentInfo) {
        // Verify the file actually exists before returning the path
        try {
          const file = new File(contentInfo.path);
          if (file.exists) {
            return contentInfo.path;
          } else {
            console.warn(`⚠️ [localStorage] Content file missing for ID ${source.audio_content_id}: ${contentInfo.path}`);
            // Don't return the path if file doesn't exist, let it fall back to other methods
          }
        } catch (error) {
          console.warn(`⚠️ [localStorage] Error checking content file:`, error);
          // Don't return the path if there's an error, let it fall back to other methods
        }
      }
    }

    // No fallback - audio must be available via audio_content_id

    return null;
  },

  /**
   * Get content path for document using document_content_id only
   */
  async getDocumentPath(source: Source): Promise<string | null> {
    await this.initialize();

    // Try content ID first (new approach)
    if (source.document_content_id) {
      const contentInfo = await contentStorage.getContentInfo(source.document_content_id);
      if (contentInfo) {
        // Verify the file actually exists before returning the path
        try {
          const file = new File(contentInfo.path);
          if (file.exists) {
            return contentInfo.path;
          } else {
            console.warn(`⚠️ [localStorage] Document file missing for ID ${source.document_content_id}: ${contentInfo.path}`);
          }
        } catch (error) {
          console.warn(`⚠️ [localStorage] Error checking document file:`, error);
        }
      }
    }

    return null;
  },

  /**
   * Get photo path by content ID
   * Downloads from cloud if not found locally
   */
  async getPhotoPath(photoContentId: ContentId): Promise<string | null> {
    await this.initialize();

    const contentInfo = await contentStorage.getContentInfo(photoContentId);
    if (contentInfo) {
      // Verify the file actually exists before returning the path
      try {
        const file = new File(contentInfo.path);
        if (file.exists) {
          return contentInfo.path;
        } else {
          console.warn(`⚠️ [localStorage] Photo file missing for ID ${photoContentId}: ${contentInfo.path}`);
        }
      } catch (error) {
        console.warn(`⚠️ [localStorage] Error checking photo file:`, error);
      }
    }

    // If photo not found locally, try to download from cloud
    try {
      console.log(`📥 [localStorage] Photo not found locally, downloading: ${photoContentId}`);
      const { storageService } = await import('./storage');
      const downloadedPath = await storageService.downloadPhotoById(photoContentId);
      return downloadedPath;
    } catch (downloadError) {
      console.warn(`⚠️ [localStorage] Failed to download photo ${photoContentId}:`, downloadError);
      return null;
    }
  },

  // ======== LEGACY PATH-BASED STORAGE METHODS (for backward compatibility) ========

  /**
   * Save text content to local storage
   */
  async saveTextContent(content: string, filename?: string): Promise<string> {
    await this.initialize();

    const fileName = filename || `source_${Date.now()}.txt`;
    const filePath = `${this.sourcesDir}${fileName}`;
    const file = new File(filePath);

    await file.write(content);

    return filePath;
  },

  /**
   * Save audio file to local storage
   */
  async saveAudioFile(sourceUri: string, filename?: string): Promise<string> {
    await this.initialize();

    const fileName = filename || `audio_${Date.now()}.m4a`;
    const filePath = `${this.audioDir}${fileName}`;
    const sourceFile = new File(sourceUri);
    const targetFile = new File(filePath);

    await sourceFile.move(targetFile);

    return filePath;
  },

  /**
   * Save transcript content to local storage
   */
  async saveTranscript(content: string, filename?: string): Promise<string> {
    await this.initialize();

    const fileName = filename || `transcript_${Date.now()}.txt`;
    const filePath = `${this.transcriptsDir}${fileName}`;
    const file = new File(filePath);

    await file.write(content);

    return filePath;
  },

  /**
   * Read text content from local storage
   */
  async readTextContent(filePath: string): Promise<string> {
    const file = new File(filePath);
    if (!file.exists) {
      throw new Error(`Local file not found: ${filePath}`);
    }

    return await file.text();
  },

  /**
   * Get file information
   */
  async getFileInfo(filePath: string): Promise<LocalFileInfo> {
    const file = new File(filePath);
    return {
      path: filePath,
      size: file.size ?? 0,
      exists: file.exists,
    };
  },

  /**
   * Save source metadata with sync status
   */
  async saveSourceMetadata(source: Partial<Source>): Promise<void> {
    await this.initialize();

    const metadataPath = `${this.metadataDir}source_${source.id || Date.now()}.json`;
    const metadata = {
      ...source,
      savedAt: new Date().toISOString(),
    };

    console.log('💾 [localStorage] Saving source metadata:', {
      id: source.id,
      title: source.title,
      document_content_id: source.document_content_id,
      content_id: source.content_id,
      audio_content_id: source.audio_content_id,
    });
    
    addStorageBreadcrumb('write', `source_${source.id}`, true, {
      hasTitle: !!source.title,
      hasContentId: !!source.content_id,
      hasAudioId: !!source.audio_content_id,
    });

    const file = new File(metadataPath);

    await file.write(JSON.stringify(metadata, null, 2));
  },

  /**
   * Load source metadata
   */
  async loadSourceMetadata(sourceId: string): Promise<Partial<Source> | null> {
    const metadataPath = `${this.metadataDir}source_${sourceId}.json`;
    const file = new File(metadataPath);

    try {
      if (!file.exists) {
        addStorageBreadcrumb('read', `source_${sourceId}`, false, { reason: 'file_not_found' });
        return null;
      }
      const content = await file.text();
      const source = JSON.parse(content);
      
      // Validate has basic required fields
      if (!source.id || !source.title) {
        console.warn(`⚠️ [localStorage] Invalid source metadata for ${sourceId}:`, { hasId: !!source.id, hasTitle: !!source.title });
        addValidationBreadcrumb(`source_${sourceId}`, false, ['Missing id or title']);
        return null;
      }
      
      addStorageBreadcrumb('read', `source_${sourceId}`, true);
      return source;
    } catch (error) {
      console.error(`❌ [localStorage] Failed to load metadata for ${sourceId}:`, error);
      addStorageBreadcrumb('read', `source_${sourceId}`, false, { error: String(error) });
      return null;
    }
  },

  /**
   * Update local source metadata
   */
  async updateLocalSource(sourceId: string, updates: Partial<Source>): Promise<void> {
    const metadata = await this.loadSourceMetadata(sourceId);
    if (metadata) {
      const updatedMetadata = {
        ...metadata,
        ...updates,
        id: sourceId, // Preserve the original ID
        updatedAt: new Date().toISOString(),
      };
      await this.saveSourceMetadata(updatedMetadata);
    } else {
      // If metadata doesn't exist, create it
      await this.saveSourceMetadata({
        ...updates,
        id: sourceId,
        updatedAt: new Date().toISOString(),
      });
    }
  },

  /**
   * List all sources (for offline-first loading)
   */
  async listAllSources(): Promise<Partial<Source>[]> {
    await this.initialize();
    
    addStorageBreadcrumb('read', 'all_sources', true, { operation: 'list' });

    const metadataDir = new Directory(this.metadataDir);
    const metadataItems = await metadataDir.list();
    const allSources: Partial<Source>[] = [];
    let corruptedCount = 0;

    for (const item of metadataItems) {
      const itemName = item instanceof File ? item.name : (item instanceof Directory ? item.name : String(item));
      if (itemName.startsWith('source_') && itemName.endsWith('.json')) {
        try {
          const file = new File(`${this.metadataDir}${itemName}`);
          const content = await file.text();
          const source = JSON.parse(content);
          
          // Validate source has required fields
          const hasRequiredFields = source.id && source.title && source.user_id && source.type;
          
          if (hasRequiredFields) {
            allSources.push(source);
          } else {
            console.warn(`⚠️ [localStorage] Source missing required fields in ${itemName}:`, {
              hasId: !!source.id,
              hasTitle: !!source.title,
              hasUserId: !!source.user_id,
              hasType: !!source.type,
            });
            corruptedCount++;
            
            addValidationBreadcrumb(
              `source_${itemName}`,
              false,
              ['Missing required fields: ' + (!source.id ? 'id ' : '') + (!source.title ? 'title ' : '') + (!source.user_id ? 'user_id ' : '') + (!source.type ? 'type' : '')]
            );
          }
        } catch (error) {
          console.warn(`❌ [localStorage] Failed to parse metadata file: ${itemName}`, error);
          corruptedCount++;
        }
      }
    }
    
    if (corruptedCount > 0) {
      console.warn(`⚠️ [localStorage] Found ${corruptedCount} corrupted/invalid source files`);
    }

    return allSources.sort((a, b) =>
      new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime()
    );
  },

  /**
   * List all pending sources (for sync queue)
   */
  async listPendingSources(): Promise<Partial<Source>[]> {
    const allSources = await this.listAllSources();
    return allSources.filter(source =>
      source.sync_status === 'pending' || source.sync_status === 'failed'
    );
  },

  /**
   * Find all sources that reference a specific audio content ID
   */
  async findSourcesByAudioContentId(audioContentId: ContentId): Promise<Partial<Source>[]> {
    const allSources = await this.listAllSources();
    return allSources.filter(source => source.audio_content_id === audioContentId);
  },

  /**
   * Find sources by document content ID
   */
  async findSourcesByDocumentContentId(documentContentId: ContentId): Promise<Partial<Source>[]> {
    const allSources = await this.listAllSources();
    return allSources.filter(source => source.document_content_id === documentContentId);
  },

  /**
   * Update sync status for a source
   */
  async updateSyncStatus(
    sourceId: string, 
    status: SyncStatus, 
    error?: string
  ): Promise<void> {
    const metadata = await this.loadSourceMetadata(sourceId);
    if (metadata) {
      metadata.sync_status = status;
      metadata.last_sync_attempt = new Date().toISOString();
      metadata.retry_count = (metadata.retry_count || 0) + (status === 'failed' ? 1 : 0);
      
      if (error) {
        metadata.sync_error = error;
      } else {
        delete metadata.sync_error;
      }
      
      addStorageBreadcrumb('write', `source_${sourceId}`, true, {
        syncStatus: status,
        hasError: !!error,
        retryCount: metadata.retry_count,
      });
      
      await this.saveSourceMetadata(metadata);
    }
  },

  /**
   * Delete only content files, keep metadata (used after successful sync)
   */
  async deleteLocalContent(sourceId: string): Promise<void> {
    const metadata = await this.loadSourceMetadata(sourceId);

    if (metadata) {
      // Delete content file
      if (metadata.local_path) {
        try {
          const file = new File(metadata.local_path);
          await file.delete();
        } catch (error) {
          console.warn(`Failed to delete local content file: ${metadata.local_path}`, error);
        }
      }

      // Delete audio file
      if (metadata.local_audio_path) {
        try {
          const file = new File(metadata.local_audio_path);
          await file.delete();
        } catch (error) {
          console.warn(`Failed to delete local audio file: ${metadata.local_audio_path}`, error);
        }
      }

      // Update metadata to remove local paths since files are deleted
      const updatedMetadata = {
        ...metadata,
        local_path: undefined,
        local_audio_path: undefined,
        sync_status: 'synced' as const,
      };

      await this.saveSourceMetadata(updatedMetadata);
    }
  },

  /**
   * Delete local files and metadata for a source (used for manual deletion)
   */
  async deleteLocalSource(sourceId: string): Promise<void> {
    const metadata = await this.loadSourceMetadata(sourceId);

    if (metadata) {
      addStorageBreadcrumb('delete', `source_${sourceId}`, true, {
        hasLocalPath: !!metadata.local_path,
        hasAudioPath: !!metadata.local_audio_path,
        photoCount: metadata.photo_content_ids?.length || 0,
      });
      
      // Delete content file
      if (metadata.local_path) {
        try {
          const file = new File(metadata.local_path);
          await file.delete();
        } catch (error) {
          console.warn(`Failed to delete local content file: ${metadata.local_path}`, error);
        }
      }

      // Delete audio file
      if (metadata.local_audio_path) {
        try {
          const file = new File(metadata.local_audio_path);
          await file.delete();
        } catch (error) {
          console.warn(`Failed to delete local audio file: ${metadata.local_audio_path}`, error);
        }
      }

      // Delete photo files
      if (metadata.photo_content_ids && Array.isArray(metadata.photo_content_ids)) {
        for (const photoContentId of metadata.photo_content_ids) {
          try {
            const contentInfo = await contentStorage.getContentInfo(photoContentId);
            if (contentInfo) {
              const file = new File(contentInfo.path);
              await file.delete();
              console.log(`📸 Deleted photo file: ${photoContentId}`);
            }
          } catch (error) {
            console.warn(`Failed to delete photo file: ${photoContentId}`, error);
          }
        }
      }

      // Delete metadata
      const metadataPath = `${this.metadataDir}source_${sourceId}.json`;
      try {
        const file = new File(metadataPath);
        await file.delete();
      } catch (error) {
        console.warn(`Failed to delete metadata file: ${metadataPath}`, error);
      }
    }
  },

  /**
   * Get storage usage statistics
   */
  async getStorageStats(): Promise<{
    totalFiles: number;
    totalSize: number;
    pendingCount: number;
    failedCount: number;
  }> {
    await this.initialize();

    let totalFiles = 0;
    let totalSize = 0;
    let pendingCount = 0;
    let failedCount = 0;

    const dirs = [this.sourcesDir, this.audioDir, this.transcriptsDir];

    for (const dirPath of dirs) {
      try {
        const dir = new Directory(dirPath);
        const items = await dir.list();
        totalFiles += items.length;

        for (const item of items) {
          if (item instanceof File) {
            totalSize += item.size ?? 0;
          }
        }
      } catch (error) {
        console.warn(`Failed to read directory: ${dirPath}`, error);
      }
    }

    const pendingSources = await this.listPendingSources();
    pendingCount = pendingSources.filter(s => s.sync_status === 'pending').length;
    failedCount = pendingSources.filter(s => s.sync_status === 'failed').length;

    return {
      totalFiles,
      totalSize,
      pendingCount,
      failedCount,
    };
  },

  // ======== OUTLINE NODES LOCAL STORAGE ========

  /**
   * Save outline nodes for a source
   */
  async saveOutlineNodes(sourceId: string, nodes: SummaryNode[]): Promise<void> {
    await this.initialize();

    const filePath = `${this.outlineNodesDir}nodes_${sourceId}.json`;
    const data = {
      sourceId,
      nodes,
      savedAt: new Date().toISOString(),
    };
    const file = new File(filePath);

    await file.write(JSON.stringify(data, null, 2));
    console.log('📝 [localStorage] Saved outline nodes for source:', sourceId);
  },

  /**
   * Load outline nodes for a source
   */
  async loadOutlineNodes(sourceId: string): Promise<SummaryNode[]> {
    await this.initialize();

    const filePath = `${this.outlineNodesDir}nodes_${sourceId}.json`;
    const file = new File(filePath);

    try {
      if (!file.exists) {
        console.log('📝 [localStorage] No outline nodes found for source:', sourceId);
        return [];
      }
      const content = await file.text();
      const data = JSON.parse(content);
      console.log('📝 [localStorage] Loaded outline nodes for source:', sourceId, `(${data.nodes.length} nodes)`);
      return data.nodes || [];
    } catch (error) {
      console.log('📝 [localStorage] No outline nodes found for source:', sourceId);
      return [];
    }
  },

  /**
   * Delete outline nodes for a source
   */
  async deleteOutlineNodes(sourceId: string): Promise<void> {
    const filePath = `${this.outlineNodesDir}nodes_${sourceId}.json`;
    const file = new File(filePath);

    try {
      await file.delete();
      console.log('📝 [localStorage] Deleted outline nodes for source:', sourceId);
    } catch (error) {
      console.warn('📝 [localStorage] Failed to delete outline nodes:', error);
    }
  },

  // ======== NOTES LOCAL STORAGE ========

  /**
   * Save notes for a source
   */
  async saveSourceNotes(sourceId: string, notes: string): Promise<void> {
    await this.initialize();

    const filePath = `${this.notesDir}notes_${sourceId}.txt`;
    const file = new File(filePath);

    await file.write(notes);

    console.log('📝 [localStorage] Saved notes for source:', sourceId);
  },

  /**
   * Load notes for a source
   */
  async loadSourceNotes(sourceId: string): Promise<string | null> {
    await this.initialize();

    const filePath = `${this.notesDir}notes_${sourceId}.txt`;
    const file = new File(filePath);

    try {
      if (!file.exists) {
        console.log('📝 [localStorage] No notes found for source:', sourceId);
        return null;
      }
      const content = await file.text();
      console.log('📝 [localStorage] Loaded notes for source:', sourceId);
      return content;
    } catch (error) {
      console.log('📝 [localStorage] No notes found for source:', sourceId);
      return null;
    }
  },

  /**
   * Delete notes for a source
   */
  async deleteSourceNotes(sourceId: string): Promise<void> {
    const filePath = `${this.notesDir}notes_${sourceId}.txt`;
    const file = new File(filePath);

    try {
      await file.delete();
      console.log('📝 [localStorage] Deleted notes for source:', sourceId);
    } catch (error) {
      console.warn('📝 [localStorage] Failed to delete notes:', error);
    }
  },

  // ======== RICH DOCUMENT LOCAL STORAGE ========

  /**
   * Save rich document for a source
   */
  async saveSourceDocument(sourceId: string, document: string): Promise<void> {
    await this.initialize();

    const filePath = `${this.notesDir}document_${sourceId}.json`;
    const file = new File(filePath);

    await file.write(document);

    console.log('📝 [localStorage] Saved rich document for source:', sourceId);
  },

  /**
   * Load rich document for a source
   */
  async loadSourceDocument(sourceId: string): Promise<string | null> {
    await this.initialize();

    const filePath = `${this.notesDir}document_${sourceId}.json`;
    const file = new File(filePath);

    try {
      if (!file.exists) {
        console.log('📝 [localStorage] No rich document found for source:', sourceId);
        return null;
      }
      const content = await file.text();
      console.log('📝 [localStorage] Loaded rich document for source:', sourceId);
      return content;
    } catch (error) {
      console.log('📝 [localStorage] No rich document found for source:', sourceId);
      return null;
    }
  },

  /**
   * Delete rich document for a source
   */
  async deleteSourceDocument(sourceId: string): Promise<void> {
    const filePath = `${this.notesDir}document_${sourceId}.json`;
    const file = new File(filePath);

    try {
      await file.delete();
      console.log('📝 [localStorage] Deleted rich document for source:', sourceId);
    } catch (error) {
      console.warn('📝 [localStorage] Failed to delete rich document:', error);
    }
  },

  /**
   * Upload text content - compatible with storage service interface
   */
  async uploadText(content: string, filename?: string): Promise<UploadResult> {
    const path = await this.saveTextContent(content, filename);
    return {
      path: `local://${path}`,
      fullUrl: `local://${path}`
    };
  },

  /**
   * Upload audio file - compatible with storage service interface
   */
  async uploadAudio(audioUri: string, filename?: string): Promise<UploadResult> {
    const path = await this.saveAudioFile(audioUri, filename);
    return {
      path: `local://${path}`,
      fullUrl: `local://${path}`
    };
  },

  /**
   * Upload transcript - compatible with storage service interface
   */
  async uploadTranscript(content: string, filename?: string): Promise<UploadResult> {
    const path = await this.saveTranscript(content, filename);
    return {
      path: `local://${path}`,
      fullUrl: `local://${path}`
    };
  },

  /**
   * Delete content - compatible with storage service interface
   */
  async deleteContent(path: string): Promise<void> {
    // Remove local:// prefix if present
    let localPath = path;
    if (path.startsWith('local://')) {
      localPath = path.replace('local://', '');
    }

    try {
      const file = new File(localPath);
      if (file.exists) {
        await file.delete();
        console.log(`Successfully deleted local file: ${localPath}`);
      }
    } catch (error) {
      console.warn(`Failed to delete local file: ${localPath}`, error);
    }
  },

  /**
   * Download content - compatible with storage service interface
   */
  async downloadContent(path: string): Promise<string> {
    // Handle local:// prefix
    let localPath = path;
    if (path.startsWith('local://')) {
      localPath = path.replace('local://', '');
    }
    
    return await this.readTextContent(localPath);
  },

  /**
   * Get signed URL - for local files, return the file:// URI
   */
  async getSignedUrl(path: string, expiresIn?: number): Promise<string> {
    // Remove local:// prefix if present
    let localPath = path;
    if (path.startsWith('local://')) {
      localPath = path.replace('local://', '');
    }

    // For local files, just return the file URI
    return localPath;
  },

  // ======== PRACTICE MATERIALS STORAGE ========

  /**
   * Save flashcards to local storage
   */
  async savePracticeFlashcards(
    sourceId: string,
    flashcardsData: any
  ): Promise<string> {
    await this.initialize();

    const sourceDir = `${this.practiceDir}${sourceId}/`;
    const directory = new Directory(sourceDir);
    if (!directory.exists) {
      await directory.create();
    }

    const filePath = `${sourceDir}flashcards.json`;
    const file = new File(filePath);

    await file.write(JSON.stringify(flashcardsData, null, 2));
    console.log(`✅ [localStorage] Saved flashcards to: ${filePath}`);

    return `local://${filePath}`;
  },

  /**
   * Save quiz to local storage
   */
  async savePracticeQuiz(
    sourceId: string,
    quizData: any
  ): Promise<string> {
    await this.initialize();

    const sourceDir = `${this.practiceDir}${sourceId}/`;
    const directory = new Directory(sourceDir);
    if (!directory.exists) {
      await directory.create();
    }

    const filePath = `${sourceDir}quiz.json`;
    const file = new File(filePath);

    await file.write(JSON.stringify(quizData, null, 2));
    console.log(`✅ [localStorage] Saved quiz to: ${filePath}`);

    return `local://${filePath}`;
  },

  /**
   * Load flashcards from local storage
   */
  async loadPracticeFlashcards(sourceId: string): Promise<any> {
    await this.initialize();

    const filePath = `${this.practiceDir}${sourceId}/flashcards.json`;
    const file = new File(filePath);

    if (!file.exists) {
      throw new Error(`Flashcards not found for source ${sourceId}`);
    }

    const content = await file.text();
    console.log(`✅ [localStorage] Loaded flashcards from: ${filePath}`);
    return JSON.parse(content);
  },

  /**
   * Load quiz from local storage
   */
  async loadPracticeQuiz(sourceId: string): Promise<any> {
    await this.initialize();

    const filePath = `${this.practiceDir}${sourceId}/quiz.json`;
    const file = new File(filePath);

    if (!file.exists) {
      throw new Error(`Quiz not found for source ${sourceId}`);
    }

    const content = await file.text();
    console.log(`✅ [localStorage] Loaded quiz from: ${filePath}`);
    return JSON.parse(content);
  },

  /**
   * Check if practice materials exist for a source
   */
  async hasPracticeMaterials(sourceId: string, type: 'flashcards' | 'quiz'): Promise<boolean> {
    await this.initialize();

    const filePath = `${this.practiceDir}${sourceId}/${type}.json`;
    const file = new File(filePath);

    return file.exists;
  },

  // ======== GROUP STORAGE METHODS ========

  /**
   * Save group metadata with sync status
   */
  async saveGroupMetadata(group: Partial<Group>): Promise<void> {
    await this.initialize();

    const metadataPath = `${this.groupsDir}group_${group.id || Date.now()}.json`;
    const metadata = {
      ...group,
      savedAt: new Date().toISOString(),
    };
    const file = new File(metadataPath);

    await file.write(JSON.stringify(metadata, null, 2));
    console.log('📂 [localStorage] Saved group metadata:', group.id);
  },

  /**
   * Load group metadata
   */
  async loadGroupMetadata(groupId: string): Promise<Partial<Group> | null> {
    const metadataPath = `${this.groupsDir}group_${groupId}.json`;
    const file = new File(metadataPath);

    try {
      if (!file.exists) {
        return null;
      }
      const content = await file.text();
      return JSON.parse(content);
    } catch (error) {
      console.warn('📂 [localStorage] Failed to load group metadata:', error);
      return null;
    }
  },

  /**
   * Update local group metadata
   */
  async updateLocalGroup(groupId: string, updates: Partial<Group>): Promise<void> {
    const metadata = await this.loadGroupMetadata(groupId);
    if (metadata) {
      const updatedMetadata = {
        ...metadata,
        ...updates,
        id: groupId, // Preserve the original ID
        updated_at: new Date().toISOString(),
      };
      await this.saveGroupMetadata(updatedMetadata);
    } else {
      // If metadata doesn't exist, create it
      await this.saveGroupMetadata({
        ...updates,
        id: groupId,
        updated_at: new Date().toISOString(),
      });
    }
    console.log('📂 [localStorage] Updated group:', groupId);
  },

  /**
   * List all groups (for offline-first loading)
   */
  async listAllGroups(): Promise<Partial<Group>[]> {
    await this.initialize();

    const groupsDir = new Directory(this.groupsDir);
    const groupItems = await groupsDir.list();
    const allGroups: Partial<Group>[] = [];

    for (const item of groupItems) {
      const itemName = item instanceof File ? item.name : (item instanceof Directory ? item.name : String(item));
      if (itemName.startsWith('group_') && itemName.endsWith('.json')) {
        try {
          const file = new File(`${this.groupsDir}${itemName}`);
          const content = await file.text();
          const group = JSON.parse(content);
          allGroups.push(group);
        } catch (error) {
          console.warn(`📂 [localStorage] Failed to parse group file: ${itemName}`, error);
        }
      }
    }

    // Sort by order_index, then by created_at
    return allGroups.sort((a, b) => {
      const orderDiff = (a.order_index || 0) - (b.order_index || 0);
      if (orderDiff !== 0) return orderDiff;
      return new Date(a.created_at || 0).getTime() - new Date(b.created_at || 0).getTime();
    });
  },

  /**
   * List all pending groups (for sync queue)
   */
  async listPendingGroups(): Promise<Partial<Group>[]> {
    const allGroups = await this.listAllGroups();
    return allGroups.filter(group =>
      group.sync_status === 'pending' || group.sync_status === 'failed'
    );
  },

  /**
   * Update sync status for a group
   */
  async updateGroupSyncStatus(
    groupId: string,
    status: SyncStatus,
    error?: string
  ): Promise<void> {
    const metadata = await this.loadGroupMetadata(groupId);
    if (metadata) {
      metadata.sync_status = status;
      metadata.last_sync_attempt = new Date().toISOString();
      metadata.retry_count = (metadata.retry_count || 0) + (status === 'failed' ? 1 : 0);

      if (error) {
        metadata.sync_error = error;
      } else {
        delete metadata.sync_error;
      }

      await this.saveGroupMetadata(metadata);
    }
    console.log('📂 [localStorage] Updated group sync status:', groupId, status);
  },

  /**
   * Delete local group metadata (used for manual deletion)
   */
  async deleteLocalGroup(groupId: string): Promise<void> {
    const metadataPath = `${this.groupsDir}group_${groupId}.json`;
    try {
      const file = new File(metadataPath);
      await file.delete();
      console.log('📂 [localStorage] Deleted group:', groupId);
    } catch (error) {
      console.warn(`📂 [localStorage] Failed to delete group metadata: ${metadataPath}`, error);
    }
  },

  /**
   * Get sources in a specific group
   */
  async getSourcesByGroup(groupId: string): Promise<Partial<Source>[]> {
    const allSources = await this.listAllSources();
    return allSources.filter(source => source.group_id === groupId);
  },

  /**
   * Get ungrouped sources
   */
  async getUngroupedSources(): Promise<Partial<Source>[]> {
    const allSources = await this.listAllSources();
    return allSources.filter(source => !source.group_id);
  },

  // ======== RAG INDICES STORAGE ========

  /**
   * Save RAG chunk index for a source
   */
  async saveRAGIndex(sourceId: string, indexData: any): Promise<void> {
    await this.initialize();

    const filePath = `${this.ragIndicesDir}index_${sourceId}.json`;
    const data = {
      sourceId,
      ...indexData,
      savedAt: new Date().toISOString(),
    };
    const file = new File(filePath);

    await file.write(JSON.stringify(data, null, 2));
    console.log('🔍 [localStorage] Saved RAG index for source:', sourceId);
  },

  /**
   * Load RAG chunk index for a source
   */
  async loadRAGIndex(sourceId: string): Promise<any | null> {
    await this.initialize();

    const filePath = `${this.ragIndicesDir}index_${sourceId}.json`;
    const file = new File(filePath);

    try {
      if (!file.exists) {
        console.log('🔍 [localStorage] No RAG index found for source:', sourceId);
        return null;
      }
      const content = await file.text();
      const data = JSON.parse(content);
      console.log('🔍 [localStorage] Loaded RAG index for source:', sourceId, `(${data.chunks?.length || 0} chunks)`);
      return data;
    } catch (error) {
      console.log('🔍 [localStorage] No RAG index found for source:', sourceId);
      return null;
    }
  },

  /**
   * Delete RAG index for a source
   */
  async deleteRAGIndex(sourceId: string): Promise<void> {
    const filePath = `${this.ragIndicesDir}index_${sourceId}.json`;
    const file = new File(filePath);

    try {
      await file.delete();
      console.log('🔍 [localStorage] Deleted RAG index for source:', sourceId);
    } catch (error) {
      console.warn('🔍 [localStorage] Failed to delete RAG index:', error);
    }
  },

  /**
   * Check if RAG index exists for a source
   */
  async hasRAGIndex(sourceId: string): Promise<boolean> {
    await this.initialize();

    const filePath = `${this.ragIndicesDir}index_${sourceId}.json`;
    const file = new File(filePath);

    return file.exists;
  },
};