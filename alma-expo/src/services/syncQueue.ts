import { Source, Group, SyncStatus, isApiError } from '../types';
import { localStorageService } from './localStorage';
import { storageService } from './storage';
import { api } from './api';
import { supabase } from '../config/supabase';
import { authService } from './auth';
import { storageSettings } from './storageSettings';
import { networkSettings } from './networkSettings';
import NetInfo from '@react-native-community/netinfo';

export interface SyncQueueItem {
  source: Partial<Source>;
  priority: number; // Higher number = higher priority
  attempts: number;
  nextRetryAt: Date;
}

export interface GroupQueueItem {
  group: Partial<Group>;
  priority: number; // Higher number = higher priority
  attempts: number;
  nextRetryAt: Date;
}

export interface SyncProgress {
  total: number;
  completed: number;
  failed: number;
  current?: string; // Current item being processed
}

/**
 * Upload queue service with retry logic for offline-first functionality
 */
export class SyncQueueService {
  private queue: SyncQueueItem[] = [];
  private groupQueue: GroupQueueItem[] = [];
  private isProcessing = false;
  private listeners: Array<(progress: SyncProgress) => void> = [];
  private retryTimeouts: Map<string, NodeJS.Timeout> = new Map();

  // Retry configuration
  private readonly MAX_RETRIES = 5;
  private readonly BASE_RETRY_DELAY = 1000; // 1 second
  private readonly MAX_RETRY_DELAY = 300000; // 5 minutes

  constructor() {
    this.setupNetworkListener();
  }

  /**
   * Setup network state listener to auto-retry on connection restore
   */
  private setupNetworkListener(): void {
    NetInfo.addEventListener(state => {
      if (state.isConnected && !this.isProcessing) {
        this.processQueue();
      }
    });
  }

  /**
   * Check if we should process uploads based on network type and upload policy
   */
  private async canProcessUpload(): Promise<boolean> {
    const networkState = await NetInfo.fetch();

    // If not connected, can't process
    if (!networkState.isConnected) {
      return false;
    }

    // Load upload policy
    const uploadPolicy = await networkSettings.getUploadPolicy();

    // Check if on WiFi
    const isWiFi = networkState.type === 'wifi' || networkState.type === 'ethernet';

    if (uploadPolicy === 'wifi-only' && !isWiFi) {
      console.log('📡 Upload policy: WiFi-only, but currently on cellular - waiting for WiFi');
      return false;
    }

    if (uploadPolicy === 'cellular-allowed') {
      return true;
    }

    if (uploadPolicy === 'ask-me') {
      // If ask-me is selected, we should have already asked at the UI level
      // Default to allowing the upload since they're trying to sync
      return true;
    }

    return true;
  }

  /**
   * Add progress listener
   */
  addProgressListener(listener: (progress: SyncProgress) => void): () => void {
    this.listeners.push(listener);
    
    // Return unsubscribe function
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index > -1) {
        this.listeners.splice(index, 1);
      }
    };
  }

  /**
   * Notify progress listeners
   */
  private notifyProgress(progress: SyncProgress): void {
    this.listeners.forEach(listener => listener(progress));
  }

  /**
   * Add source to sync queue
   */
  async addToQueue(source: Partial<Source>, priority: number = 1): Promise<void> {
    // Check if in local-only mode - don't queue if so
    const storageConfig = await storageSettings.loadSettings();
    if (storageConfig.mode === 'local') {
      console.log('💾 Local-only mode: skipping queue addition for source:', source.title);
      return;
    }

    const existingIndex = this.queue.findIndex(item => item.source.id === source.id);

    if (existingIndex > -1) {
      // Update existing item
      this.queue[existingIndex].source = source;
      this.queue[existingIndex].priority = Math.max(this.queue[existingIndex].priority, priority);
    } else {
      // Add new item
      this.queue.push({
        source,
        priority,
        attempts: 0,
        nextRetryAt: new Date(),
      });
    }

    // Sort by priority (highest first)
    this.queue.sort((a, b) => b.priority - a.priority);

    // Start processing if not already running
    if (!this.isProcessing) {
      this.processQueue();
    }
  }

  /**
   * Process the sync queue (groups first, then sources)
   */
  async processQueue(): Promise<void> {
    if (this.isProcessing) return;

    // Check storage settings - skip sync if in local-only mode
    const storageConfig = await storageSettings.loadSettings();
    if (storageConfig.mode === 'local') {
      console.log('💾 Local-only mode: skipping cloud sync queue processing');
      return;
    }

    // Check if upload is allowed based on network type and policy
    const canProcess = await this.canProcessUpload();
    if (!canProcess) {
      console.log('📡 Upload policy prevents processing at this time');
      return;
    }

    this.isProcessing = true;

    try {
      // Process groups FIRST (before sources, since sources reference groups)
      while (this.groupQueue.length > 0) {
        const item = this.groupQueue[0];

        // Check if it's time to retry
        if (item.nextRetryAt > new Date()) {
          break;
        }

        // Remove from queue before processing
        this.groupQueue.shift();

        this.notifyProgress({
          total: this.groupQueue.length + this.queue.length + 1,
          completed: 0,
          failed: 0,
          current: `Group: ${item.group.name}`,
        });

        try {
          await this.syncGroup(item.group);
          console.log(`✅ Successfully synced group: ${item.group.name}`);
        } catch (error) {
          console.error(`❌ Failed to sync group: ${item.group.name}`, error);
          await this.handleGroupSyncFailure(item, error);
        }
      }

      // Then process sources
      while (this.queue.length > 0) {
        const item = this.queue[0];

        // Check if it's time to retry
        if (item.nextRetryAt > new Date()) {
          break;
        }

        // Remove from queue before processing
        this.queue.shift();

        this.notifyProgress({
          total: this.queue.length + 1,
          completed: 0,
          failed: 0,
          current: item.source.title,
        });

        try {
          await this.syncSource(item.source);
          console.log(`✅ Successfully synced source: ${item.source.title}`);
        } catch (error) {
          console.error(`❌ Failed to sync source: ${item.source.title}`, error);
          await this.handleSyncFailure(item, error);
        }
      }
    } finally {
      this.isProcessing = false;

      // Notify final progress
      const pendingSources = await localStorageService.listPendingSources();
      const pendingGroups = await localStorageService.listPendingGroups();
      this.notifyProgress({
        total: pendingSources.length + pendingGroups.length,
        completed: pendingSources.filter(s => s.sync_status === 'synced').length +
                   pendingGroups.filter(g => g.sync_status === 'synced').length,
        failed: pendingSources.filter(s => s.sync_status === 'failed').length +
                pendingGroups.filter(g => g.sync_status === 'failed').length,
      });
    }
  }

  /**
   * Sync a single source
   */
  private async syncSource(source: Partial<Source>): Promise<void> {
    if (!source.id) {
      throw new Error('Source ID is required for syncing');
    }

    // Ensure user is authenticated before syncing
    if (!authService.isAuthenticated()) {
      // Try to refresh session
      const refreshed = await authService.refreshSession();
      if (!refreshed) {
        throw new Error('User must be authenticated to sync. Please restart the app.');
      }
    }
    
    await localStorageService.updateSyncStatus(source.id, 'syncing');
    
    try {
      if (source.type === 'text') {
        await this.syncTextSource(source);
      } else if (source.type === 'audio') {
        await this.syncAudioSource(source);
      } else if (source.type === 'url') {
        // URL sources (including YouTube) are treated like text sources
        await this.syncTextSource(source);
      } else if (source.type === 'photo') {
        await this.syncPhotoSource(source);
      } else {
        throw new Error(`Unsupported source type: ${source.type}`);
      }

      await localStorageService.updateSyncStatus(source.id, 'synced');
      
      // Keep local content for offline access - don't delete after sync
      // This allows the app to work offline with already synced content
      // await localStorageService.deleteLocalContent(source.id);
      
    } catch (error) {
      await localStorageService.updateSyncStatus(
        source.id, 
        'failed', 
        error instanceof Error ? error.message : 'Unknown error'
      );
      throw error;
    }
  }

  /**
   * Sync text source using fixed-path storage
   */
  private async syncTextSource(source: Partial<Source>): Promise<void> {
    if (!source.id) {
      throw new Error('Source ID required for text source sync');
    }

    // Load content from local storage
    let content = '';

    try {
      content = await localStorageService.loadSourceContent(source);
    } catch (error) {
      console.warn('⚠️ [SYNC] Failed to load content from local storage:', error);

      // Check if content was already uploaded to cloud storage (from immediate cloud upload)
      const userId = authService.getCurrentUserId();
      if (userId) {
        try {
          const sourcePath = `${userId}/sources/${source.id}.txt`;
          const { data: downloadData, error: downloadError } = await supabase.storage
            .from('alma-uploads')
            .download(sourcePath);

          if (!downloadError && downloadData) {
            content = await downloadData.text();
            console.log(`✅ [SYNC] Content already exists in cloud: ${content.length} chars`);

            // Content is already in cloud, just verify and create DB record
            if (content && content.trim().length > 0) {
              // Don't return early - continue with the normal flow to create DB records
            } else {
              throw new Error('Content is empty - cannot upload');
            }
          } else {
            // Content not in cloud either
            throw new Error('Content is empty - cannot upload');
          }
        } catch (cloudError) {
          console.warn('⚠️ [SYNC] Also failed to retrieve from cloud:', cloudError);
          throw new Error('Content is empty - cannot upload');
        }
      } else {
        throw new Error('Content is empty - cannot upload');
      }
    }

    // Validate content
    if (!content || content.trim().length === 0) {
      console.warn(`⚠️ [SYNC] Source ${source.id} has empty content`);
      throw new Error('Content is empty - cannot upload');
    }

    // Get authenticated user ID
    const userId = authService.getCurrentUserId();
    if (!userId) {
      throw new Error('User must be authenticated to create source');
    }

    // Upload to fixed path: userId/sources/{sourceId}.txt (upsert will replace if exists)
    const sourcePath = `${userId}/sources/${source.id}.txt`;

    console.log(`📤 [SYNC] Uploading ${content.length} characters to fixed path`);
    const { error: uploadError } = await supabase.storage
      .from('alma-uploads')
      .upload(sourcePath, content, {
        contentType: 'text/plain',
        upsert: true, // This will replace if already exists
      });

    if (uploadError) {
      throw new Error(`Failed to upload content: ${uploadError.message}`);
    }

    console.log('✅ [SYNC] Content uploaded to fixed path:', sourcePath);

    const sourceData: any = {
      user_id: userId,
      title: source.title,
      type: source.type || 'text', // Preserve the original type (url, text, etc.)

      is_ephemeral: false,
      created_at: source.created_at,
      last_opened_at: source.last_opened_at,
      group_id: source.group_id ?? null,

      // Include video_identifier for YouTube URLs
      video_identifier: source.video_identifier,
      // Include original_url for URL sources
      original_url: source.original_url,
      // Include original_document_filename (just the filename, not the content)
      original_document_filename: source.original_document_filename,
      // Note: document_content_id and document_mime_type are LOCAL ONLY - not synced to cloud
      // Note: webpage_title and favicon_url are device-computed, not synced to DB
    };

    console.log('📤 [SYNC] Upserting source to database:', {
      id: source.id,
      type: sourceData.type,
      video_identifier: sourceData.video_identifier,
      title: sourceData.title,
    });

    // Use upsert to handle both new sources and updates
    const { data, error } = await supabase
      .from('sources')
      .upsert([{ ...sourceData, id: source.id }], { onConflict: 'id' })
      .select()
      .single();

    if (error) throw error;

    // Note: Summary nodes are now saved via rich document JSON system, not in database
  }

  /**
   * Sync audio source with conditional cloud upload
   */
  private async syncAudioSource(source: Partial<Source>): Promise<void> {
    if (!source.id) {
      throw new Error('Source ID required for audio source sync');
    }
    
    // Load settings to determine upload strategy
    await storageSettings.loadSettings();
    const isLocalStorage = storageSettings.isLocalOnly();
    const isEphemeral = source.is_ephemeral || false;

    // Decision logic for cloud audio upload
    // Upload audio to cloud if storage mode is cloud and source is not ephemeral
    // (Transcription mode is irrelevant for audio storage)
    const shouldUploadToCloud = !isLocalStorage && !isEphemeral;
    
    let audioUploadResult: any = null;
    let audioContentId = source.audio_content_id;
    let audioCloudPath: string | null = null;
    
    if (shouldUploadToCloud && source.audio_content_id) {
      try {
        console.log('☁️ [SYNC-AUDIO] Uploading audio to cloud for:', source.title);

        // Get local audio path from content ID
        const localAudioPath = source.audio_content_id ? await localStorageService.getAudioPath(source) : null;

        if (localAudioPath) {
          // contentId already includes extension (e.g., "abc123.wav")
          // No need to lookup MIME type separately
          console.log(`☁️ [SYNC-AUDIO] Uploading audio: ${source.audio_content_id}`);

          // Upload using content-addressable storage (hash-based path)
          // contentId includes extension, so no mimeType parameter needed
          audioUploadResult = await storageService.uploadFileByContentId(
            source.audio_content_id,
            localAudioPath,
            undefined, // mimeType not needed, extracted from contentId
            { forceCloud: true }
          );
          audioCloudPath = audioUploadResult.cloudPath;
          console.log('✅ [SYNC-AUDIO] Audio uploaded to cloud:', audioCloudPath);
        }
      } catch (error) {
        console.warn('⚠️ [SYNC-AUDIO] Failed to upload audio to cloud:', error);
        // Continue with sync without cloud audio
      }
    } else {
      if (isEphemeral) {
        console.log('⏰ [SYNC-AUDIO] Ephemeral source: audio will be uploaded temporarily during transcription only');
      } else {
        console.log('💾 [SYNC-AUDIO] Audio remains local only:', { transcriptionMode, isLocalStorage });
      }
    }
    
    // Handle transcript sync if available
    let transcriptContentId: string | undefined;
    let textPtr = '';
    
    if (source.content_id) {
      try {
        console.log('🔑 [SYNC-AUDIO] Syncing transcript via content ID:', source.content_id);
        const transcript = await localStorageService.loadSourceContent(source);
        if (transcript && transcript.trim()) {
          const transcriptUpload = await storageService.uploadByContentId(source.content_id, transcript, 'text/plain');
          transcriptContentId = source.content_id;
          textPtr = transcriptUpload.cloudPath;
          console.log('✅ [SYNC-AUDIO] Transcript uploaded via content ID');
        }
      } catch (error) {
        console.warn('⚠️ [SYNC-AUDIO] Failed to sync transcript via content ID:', error);
      }
    }
    
    // Get authenticated user ID
    const userId = authService.getCurrentUserId();
    if (!userId) {
      throw new Error('User must be authenticated to create source');
    }
    
    const sourceData: any = {
      user_id: userId,
      title: source.title,
      type: 'audio',
      
      // Content-addressable storage
      content_id: transcriptContentId,
      audio_content_id: audioContentId,
      
      is_ephemeral: isEphemeral,
      created_at: source.created_at,
      last_opened_at: source.last_opened_at,
      group_id: source.group_id ?? null,
    };
    
    // Use upsert to handle both new sources and updates
    const { data, error } = await supabase
      .from('sources')
      .upsert([{ ...sourceData, id: source.id }], { onConflict: 'id' })
      .select()
      .single();
    
    if (error) {
      throw new Error(`Failed to create source in database: ${error.message}`);
    }
    
    console.log('✅ Audio source uploaded to cloud successfully');

    // Update local metadata to mark as synced
    await localStorageService.saveSourceMetadata({
      ...source,
      sync_status: 'synced',
    });
  }

  private async syncPhotoSource(source: Partial<Source>): Promise<void> {
    if (!source.id) {
      throw new Error('Source ID required for photo source sync');
    }

    console.log('📸 [SYNC-PHOTO] Starting photo sync for:', source.title);

    // Load settings to determine upload strategy
    await storageSettings.loadSettings();
    const isLocalStorage = storageSettings.isLocalOnly();
    const isEphemeral = source.is_ephemeral || false;

    // For photos: only upload to cloud if storage mode is cloud and source is not ephemeral
    const shouldUploadToCloud = !isLocalStorage && !isEphemeral;

    // Get authenticated user ID
    const userId = authService.getCurrentUserId();
    if (!userId) {
      throw new Error('User must be authenticated to sync source');
    }

    // Handle photo content upload if needed
    let photoContentIds = source.photo_content_ids || [];
    let successfullyUploadedPhotos: string[] = [];

    if (shouldUploadToCloud && photoContentIds && photoContentIds.length > 0) {
      try {
        console.log(`📸 [SYNC-PHOTO] Uploading ${photoContentIds.length} photos to cloud`);

        for (const photoContentId of photoContentIds) {
          try {
            const localPhotoPath = await localStorageService.getPhotoPath(photoContentId);
            if (localPhotoPath) {
              await storageService.uploadFileByContentId(
                photoContentId,
                localPhotoPath,
                'image/jpeg',
                { forceCloud: true }
              );
              console.log(`✅ [SYNC-PHOTO] Photo uploaded to cloud: ${photoContentId}`);
              successfullyUploadedPhotos.push(photoContentId);
            } else {
              console.warn(`⚠️ [SYNC-PHOTO] Photo not found locally: ${photoContentId}`);
            }
          } catch (error) {
            console.warn(`⚠️ [SYNC-PHOTO] Failed to upload photo ${photoContentId}:`, error);
            // Continue with other photos even if one fails
          }
        }

        // Update photoContentIds to only include successfully uploaded photos
        if (successfullyUploadedPhotos.length < photoContentIds.length) {
          console.warn(`⚠️ [SYNC-PHOTO] Only ${successfullyUploadedPhotos.length}/${photoContentIds.length} photos uploaded successfully`);
          console.log(`   Using successfully uploaded photos for cloud sync`);
          photoContentIds = successfullyUploadedPhotos;
        }
      } catch (error) {
        console.warn('⚠️ [SYNC-PHOTO] Failed to upload photos to cloud:', error);
        // Continue with sync using only successfully uploaded photos
        photoContentIds = successfullyUploadedPhotos;
      }
    } else {
      if (isEphemeral) {
        console.log('⏰ [SYNC-PHOTO] Ephemeral source: photos will remain local only');
      } else {
        console.log('💾 [SYNC-PHOTO] Photos remain local only:', { isLocalStorage });
      }
    }

    // Prepare source data for cloud sync
    const sourceData: any = {
      id: source.id,
      user_id: userId,
      title: source.title || 'Untitled Photos',
      type: 'photo',
      group_id: source.group_id,
      photo_content_ids: photoContentIds,
      is_ephemeral: isEphemeral,
      created_at: source.created_at || new Date().toISOString(),
      last_opened_at: source.last_opened_at || new Date().toISOString(),
    };

    // Sync to cloud database if not local-only
    if (!isLocalStorage) {
      try {
        console.log('☁️ [SYNC-PHOTO] Syncing photo source metadata to cloud');
        const { error } = await supabase
          .from('sources')
          .upsert(sourceData, { onConflict: 'id' });

        if (error) throw error;
        console.log('✅ [SYNC-PHOTO] Photo source synced to cloud');
      } catch (error) {
        console.warn('⚠️ [SYNC-PHOTO] Failed to sync to cloud, keeping local:', error);
        // Keep local copy even if cloud sync fails
      }
    }

    // Update local metadata to mark as synced
    await localStorageService.saveSourceMetadata({
      ...source,
      sync_status: 'synced',
    });
  }


  /**
   * Wait for transcription to complete
   * NOTE: With the new convert-and-transcribe endpoint using sync mode,
   * this method should rarely be needed as transcripts return immediately
   */
  private async waitForTranscription(predictionId: string): Promise<string> {
    console.warn('⚠️ [WAIT-TRANSCRIPTION] DEPRECATED: convert-and-transcribe uses sync mode, polling should not be needed');
    console.log('⏰ [WAIT-TRANSCRIPTION] Attempting to wait for predictionId:', predictionId);
    
    // Since we deprecated the old transcribeStatus endpoint and the new endpoint
    // works in sync mode, we can't actually poll for status anymore.
    // This is mainly for backward compatibility.
    
    throw new Error('Transcription polling is deprecated with convert-and-transcribe sync mode');
  }

  /**
   * Handle sync failure with exponential backoff
   */
  private async handleSyncFailure(item: SyncQueueItem, error: any): Promise<void> {
    const errorMessage = error instanceof Error ? error.message : String(error);
    
    // Don't retry for certain permanent failures
    const permanentFailurePatterns = [
      'Content is empty - cannot upload',
      'Content not found',
      'No content_id available',
      'Source ID is required',
      'Unsupported source type'
    ];
    
    const isPermanentFailure = permanentFailurePatterns.some(pattern => 
      errorMessage.includes(pattern)
    );
    
    if (isPermanentFailure) {
      console.warn(`❌ Permanent failure for source "${item.source.title}": ${errorMessage}`);
      console.warn(`🚫 Source will not be retried. Consider removing corrupted source.`);
      
      // Mark as failed permanently
      if (item.source.id) {
        await localStorageService.updateSyncStatus(
          item.source.id,
          'failed',
          `Permanent failure: ${errorMessage}`
        );
      }
      return;
    }
    
    item.attempts++;
    
    if (item.attempts >= this.MAX_RETRIES) {
      console.error(`Max retries reached for source: ${item.source.title}`);
      return;
    }
    
    // Calculate exponential backoff delay
    const delay = Math.min(
      this.BASE_RETRY_DELAY * Math.pow(2, item.attempts - 1),
      this.MAX_RETRY_DELAY
    );
    
    item.nextRetryAt = new Date(Date.now() + delay);
    
    // Re-add to queue
    this.queue.push(item);
    this.queue.sort((a, b) => b.priority - a.priority);
    
    console.log(`Retrying source "${item.source.title}" in ${delay}ms (attempt ${item.attempts}/${this.MAX_RETRIES})`);
    
    // Schedule next processing attempt
    const timeoutId = setTimeout(() => {
      this.retryTimeouts.delete(item.source.id!);
      if (!this.isProcessing) {
        this.processQueue();
      }
    }, delay);
    
    if (item.source.id) {
      this.retryTimeouts.set(item.source.id, timeoutId);
    }
  }

  /**
   * Manually retry a failed source
   */
  async retrySource(sourceId: string): Promise<void> {
    const metadata = await localStorageService.loadSourceMetadata(sourceId);
    if (metadata) {
      await localStorageService.updateSyncStatus(sourceId, 'pending');
      await this.addToQueue(metadata, 10); // High priority for manual retries
    }
  }

  /**
   * Load and initialize queue from local storage
   */
  async initializeFromLocalStorage(): Promise<void> {
    // Check if in local-only mode - don't initialize queue if so
    const storageConfig = await storageSettings.loadSettings();
    if (storageConfig.mode === 'local') {
      console.log('💾 Local-only mode: skipping queue initialization');
      return;
    }

    // Initialize groups first
    const pendingGroups = await localStorageService.listPendingGroups();
    for (const group of pendingGroups) {
      if (group.sync_status === 'pending' || group.sync_status === 'failed') {
        await this.addGroupToQueue(group);
      }
    }

    // Then initialize sources
    const pendingSources = await localStorageService.listPendingSources();
    for (const source of pendingSources) {
      if (source.sync_status === 'pending' || source.sync_status === 'failed') {
        await this.addToQueue(source);
      }
    }
  }

  /**
   * Add group to sync queue
   */
  async addGroupToQueue(group: Partial<Group>, priority: number = 1): Promise<void> {
    // Check if in local-only mode - don't queue if so
    const storageConfig = await storageSettings.loadSettings();
    if (storageConfig.mode === 'local') {
      console.log('💾 Local-only mode: skipping queue addition for group:', group.name);
      return;
    }

    const existingIndex = this.groupQueue.findIndex(item => item.group.id === group.id);

    if (existingIndex > -1) {
      // Update existing item
      this.groupQueue[existingIndex].group = group;
      this.groupQueue[existingIndex].priority = Math.max(this.groupQueue[existingIndex].priority, priority);
    } else {
      // Add new item
      this.groupQueue.push({
        group,
        priority,
        attempts: 0,
        nextRetryAt: new Date(),
      });
    }

    // Sort by priority (highest first)
    this.groupQueue.sort((a, b) => b.priority - a.priority);

    // Start processing if not already running
    if (!this.isProcessing) {
      this.processQueue();
    }
  }

  /**
   * Sync a single group to Supabase
   */
  private async syncGroup(group: Partial<Group>): Promise<void> {
    if (!group.id) {
      throw new Error('Group ID is required for syncing');
    }

    // Ensure user is authenticated before syncing
    if (!authService.isAuthenticated()) {
      const refreshed = await authService.refreshSession();
      if (!refreshed) {
        throw new Error('User must be authenticated to sync. Please restart the app.');
      }
    }

    await localStorageService.updateGroupSyncStatus(group.id, 'syncing');

    try {
      const userId = authService.getCurrentUserId();
      if (!userId) {
        throw new Error('User must be authenticated to create group');
      }

      const groupData: any = {
        user_id: userId,
        name: group.name,
        color: group.color,
        emoji: group.emoji,
        order_index: group.order_index || 0,
        is_pinned: group.is_pinned || false,
        priority: group.priority,
        sync_status: group.sync_status || 'synced',
        created_at: group.created_at,
        updated_at: group.updated_at || new Date().toISOString(),
      };

      console.log('📂 [SYNC] Upserting group to database:', {
        id: group.id,
        name: groupData.name,
      });

      // Use upsert to handle both new groups and updates
      const { data, error } = await supabase
        .from('groups')
        .upsert([{ ...groupData, id: group.id }], { onConflict: 'id' })
        .select()
        .single();

      if (error) throw error;

      await localStorageService.updateGroupSyncStatus(group.id, 'synced');

      console.log('✅ [SYNC] Group synced successfully:', group.name);
    } catch (error) {
      await localStorageService.updateGroupSyncStatus(
        group.id,
        'failed',
        error instanceof Error ? error.message : 'Unknown error'
      );
      throw error;
    }
  }

  /**
   * Handle group sync failure with exponential backoff
   */
  private async handleGroupSyncFailure(item: GroupQueueItem, error: any): Promise<void> {
    const errorMessage = error instanceof Error ? error.message : String(error);

    // Don't retry for certain permanent failures
    const permanentFailurePatterns = [
      'Group ID is required',
      'User must be authenticated',
    ];

    const isPermanentFailure = permanentFailurePatterns.some(pattern =>
      errorMessage.includes(pattern)
    );

    if (isPermanentFailure) {
      console.warn(`❌ Permanent failure for group "${item.group.name}": ${errorMessage}`);
      console.warn(`🚫 Group will not be retried.`);

      if (item.group.id) {
        await localStorageService.updateGroupSyncStatus(
          item.group.id,
          'failed',
          `Permanent failure: ${errorMessage}`
        );
      }
      return;
    }

    item.attempts++;

    if (item.attempts >= this.MAX_RETRIES) {
      console.error(`Max retries reached for group: ${item.group.name}`);
      return;
    }

    // Calculate exponential backoff delay
    const delay = Math.min(
      this.BASE_RETRY_DELAY * Math.pow(2, item.attempts - 1),
      this.MAX_RETRY_DELAY
    );

    item.nextRetryAt = new Date(Date.now() + delay);

    // Re-add to queue
    this.groupQueue.push(item);
    this.groupQueue.sort((a, b) => b.priority - a.priority);

    console.log(`Retrying group "${item.group.name}" in ${delay}ms (attempt ${item.attempts}/${this.MAX_RETRIES})`);

    // Schedule next processing attempt
    const timeoutId = setTimeout(() => {
      this.retryTimeouts.delete(item.group.id!);
      if (!this.isProcessing) {
        this.processQueue();
      }
    }, delay);

    if (item.group.id) {
      this.retryTimeouts.set(item.group.id, timeoutId);
    }
  }

  /**
   * Manually retry a failed group
   */
  async retryGroup(groupId: string): Promise<void> {
    const metadata = await localStorageService.loadGroupMetadata(groupId);
    if (metadata) {
      await localStorageService.updateGroupSyncStatus(groupId, 'pending');
      await this.addGroupToQueue(metadata, 10); // High priority for manual retries
    }
  }

  /**
   * Get current queue status
   */
  getQueueStatus(): {
    queueLength: number;
    isProcessing: boolean;
    pendingItems: SyncQueueItem[];
  } {
    return {
      queueLength: this.queue.length,
      isProcessing: this.isProcessing,
      pendingItems: [...this.queue],
    };
  }

  /**
   * Reinitialize queue when switching from local-only to cloud mode
   * Call this when user enables cloud sync
   */
  async reinitializeForCloudMode(): Promise<void> {
    console.log('☁️ Reinitializing sync queue for cloud mode...');

    // Clear existing queue
    this.queue = [];
    this.groupQueue = [];
    this.retryTimeouts.forEach(timeout => clearTimeout(timeout));
    this.retryTimeouts.clear();
    this.isProcessing = false;

    // Reload from local storage
    await this.initializeFromLocalStorage();
  }

  /**
   * Clear all timeouts and stop processing
   */
  stop(): void {
    this.retryTimeouts.forEach(timeout => clearTimeout(timeout));
    this.retryTimeouts.clear();
    this.isProcessing = false;
  }
}

// Global instance
export const syncQueue = new SyncQueueService();
