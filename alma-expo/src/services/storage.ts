import { supabase } from '../config/supabase';
import { authService } from './auth';
import { storageSettings } from './storageSettings';
import { localStorageService } from './localStorage';
import { ContentId, isValidContentId, shortContentId } from '../utils/crypto';
import { v4 as uuidv4 } from 'uuid';
import * as FileSystem from 'expo-file-system';
import { File, Directory, Paths } from 'expo-file-system';

// Track in-progress compressions to prevent race conditions
// Maps sourceId -> Promise<string> to allow waiting for concurrent requests
const compressionInProgress = new Map<string, Promise<string>>();

export interface UploadResult {
  path: string;
  fullUrl: string;
}

export interface ContentUploadResult {
  contentId: ContentId;
  cloudPath: string;
  fullUrl: string;
  size: number;
  mimeType: string;
}

// Object path generation for different content types
function generateObjectPath(userId: string, contentType: 'text' | 'audio' | 'pdf' | 'ppt' | 'youtube-transcript', videoId?: string): string {
  const uuid = uuidv4();
  
  switch (contentType) {
    case 'text':
      return `${userId}/uploads/text/${uuid}.txt`;
    case 'audio':
      return `${userId}/uploads/audio/${uuid}.m4a`;
    case 'pdf':
      return `${userId}/uploads/pdf/${uuid}.pdf`;
    case 'ppt':
      return `${userId}/uploads/ppt/${uuid}.pptx`;
    case 'youtube-transcript':
      return `${userId}/derived/youtube/${videoId || uuid}.txt`;
    default:
      throw new Error(`Unsupported content type: ${contentType}`);
  }
}

// Content-addressable object path generation using content IDs
function generateContentBasedPath(userId: string, contentId: ContentId, mimeType?: string): string {
  // Parse contentId to extract hash and extension
  const { parseContentId } = require('../utils/crypto');
  const parsed = parseContentId(contentId);

  if (!parsed) {
    throw new Error(`Invalid content ID: ${contentId}`);
  }

  // If contentId already has extension, use it; otherwise get from MIME type
  const extension = parsed.extension || (mimeType ? getExtensionFromMimeType(mimeType) : '');
  const hash = parsed.hash;

  // Store content by hash in a content-addressable directory structure
  // Use first 2 chars of hash for directory sharding (like git)
  const prefix = hash.substring(0, 2);
  const filename = hash.substring(2);

  return `${userId}/content/${prefix}/${filename}${extension ? `.${extension}` : ''}`;
}

// Get file extension from MIME type
function getExtensionFromMimeType(mimeType: string): string {
  const extensions: Record<string, string> = {
    'text/plain': 'txt',
    'text/markdown': 'md',
    'application/json': 'json',
    'audio/mp4': 'm4a',
    'audio/mpeg': 'mp3',
    'audio/wav': 'wav',
    'audio/aac': 'aac',
    'audio/ogg': 'ogg',
    'application/pdf': 'pdf',
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'video/mp4': 'mp4'
  };
  
  return extensions[mimeType] || 'bin';
}

// Content type mapping for Supabase Storage uploads
function getContentType(type: 'text' | 'audio' | 'pdf' | 'ppt'): string {
  switch (type) {
    case 'text':
      return 'text/plain';
    case 'audio':
      return 'audio/mp4';
    case 'pdf':
      return 'application/pdf';
    case 'ppt':
      return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    default:
      throw new Error(`Unsupported type: ${type}`);
  }
}

export const storageService = {
  async getUserId(): Promise<string> {
    const userId = authService.getCurrentUserId();
    if (!userId) {
      throw new Error('User must be authenticated to access storage');
    }
    return userId;
  },

  async uploadText(content: string, filename?: string): Promise<UploadResult> {
    // Load storage settings
    await storageSettings.loadSettings();
    
    // Use local storage if in local-only mode
    if (storageSettings.isLocalOnly()) {
      return await localStorageService.uploadText(content, filename);
    }
    
    // Otherwise use cloud storage
    const userId = await this.getUserId();
    
    // Validate content
    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      throw new Error('Content cannot be empty or invalid');
    }
    
    // Generate object path for Supabase Storage
    const objectPath = generateObjectPath(userId, 'text');
    
    console.log(`Uploading text content of ${content.length} characters to Supabase Storage: ${objectPath}`);
    
    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .upload(objectPath, content, {
        contentType: getContentType('text'),
        upsert: true
      });

    if (error) {
      throw new Error(`Failed to upload to Supabase Storage: ${error.message}`);
    }
    
    return {
      path: objectPath,
      fullUrl: objectPath
    };
  },

  async uploadAudio(audioUri: string, filename?: string, options?: { ephemeral?: boolean; forceCloud?: boolean }): Promise<UploadResult> {
    // Load storage settings to determine upload strategy
    await storageSettings.loadSettings();

    const isLocalStorage = storageSettings.isLocalOnly();
    const isEphemeral = options?.ephemeral || false;
    const forceCloud = options?.forceCloud || false;

    // Decision logic for cloud audio upload
    // Upload to cloud if: forceCloud OR (storage mode is cloud AND not ephemeral)
    const shouldUploadToCloud = forceCloud || (!isLocalStorage && !isEphemeral);

    if (!shouldUploadToCloud) {
      console.log(`💾 Using local audio storage: storage=${isLocalStorage ? 'local' : 'cloud'}, ephemeral=${isEphemeral}`);
      return await localStorageService.uploadAudio(audioUri, filename);
    }

    // Upload to cloud storage
    console.log(`☁️ Uploading audio to cloud: storage=cloud, ephemeral=${isEphemeral}`);

    const userId = await this.getUserId();

    // Validate audio file
    if (!audioUri) {
      throw new Error('Audio URI is required');
    }

    // Generate object path for cloud storage
    const objectPath = generateObjectPath(userId, 'audio');

    console.log(`Uploading audio file to Supabase Storage: ${objectPath}`);

    // Read audio file
    let audioData: string | Uint8Array;
    let normalizedPath = audioUri;

    // Normalize file path
    if (audioUri.startsWith('file://')) {
      normalizedPath = audioUri.replace('file://', '');
    } else if (audioUri.startsWith('local://')) {
      normalizedPath = audioUri.replace('local://', '');
    }

    try {
      // Use new File API for binary files
      const file = new File(normalizedPath);
      if (!file.exists) {
        throw new Error(`Audio file not found: ${normalizedPath}`);
      }

      // Read as binary directly (much faster than base64 conversion for large files)
      audioData = await file.bytes();
    } catch (error) {
      throw new Error(`Failed to read audio file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
    
    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .upload(objectPath, audioData, {
        contentType: getContentType('audio'),
        upsert: true
      });

    if (error) {
      throw new Error(`Failed to upload audio to Supabase Storage: ${error.message}`);
    }
    
    return {
      path: objectPath,
      fullUrl: objectPath
    };
  },

  async uploadAudioAsWav(audioUri: string, filename?: string, options?: { ephemeral?: boolean; forceCloud?: boolean }): Promise<UploadResult> {
    // Load storage and transcription settings to determine upload strategy
    await storageSettings.loadSettings();
    
    const { transcriptionSettings } = await import('./transcriptionSettings');
    await transcriptionSettings.loadSettings();
    
    const transcriptionMode = transcriptionSettings.getMode();
    const isLocalStorage = storageSettings.isLocalOnly();
    const isEphemeral = options?.ephemeral || false;
    const forceCloud = options?.forceCloud || false;
    
    // Decision logic for cloud audio upload
    const shouldUploadToCloud = forceCloud || 
      (transcriptionMode === 'cloud' && !isLocalStorage);
    
    if (!shouldUploadToCloud) {
      console.log(`💾 WAV upload disabled for local transcription: transcription=${transcriptionMode}, storage=${isLocalStorage ? 'local' : 'cloud'}, ephemeral=${isEphemeral}`);
      throw new Error('WAV upload is only supported for cloud transcription mode with cloud storage.');
    }
    
    // Upload WAV to cloud storage for cloud transcription
    console.log(`☁️ Uploading WAV audio to cloud: transcription=${transcriptionMode}, storage=cloud, ephemeral=${isEphemeral}`);
    
    const userId = await this.getUserId();
    
    // Validate audio file
    if (!audioUri) {
      throw new Error('Audio URI is required');
    }
    
    // Generate object path for WAV file
    const uuid = require('uuid').v4();
    const objectPath = `${userId}/uploads/audio-wav/${uuid}.wav`;
    
    console.log(`Uploading WAV audio file to Supabase Storage: ${objectPath}`);
    
    // Read WAV file
    let audioData: string | Uint8Array;
    let normalizedPath = audioUri;
    
    // Normalize file path
    if (audioUri.startsWith('file://')) {
      normalizedPath = audioUri.replace('file://', '');
    } else if (audioUri.startsWith('local://')) {
      normalizedPath = audioUri.replace('local://', '');
    }
    
    try {
      // Use new File API for binary files
      const file = new File(normalizedPath);
      if (!file.exists) {
        throw new Error(`WAV audio file not found: ${normalizedPath}`);
      }

      // Read as binary directly (much faster than base64 conversion for large files)
      audioData = await file.bytes();
    } catch (error) {
      throw new Error(`Failed to read WAV audio file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .upload(objectPath, audioData, {
        contentType: 'audio/wav',
        upsert: true
      });

    if (error) {
      throw new Error(`Failed to upload WAV audio to Supabase Storage: ${error.message}`);
    }

    return {
      path: objectPath,
      fullUrl: objectPath
    };
  },

  async uploadTranscript(content: string, filename?: string): Promise<UploadResult> {
    // Load storage settings
    await storageSettings.loadSettings();
    
    // Use local storage if in local-only mode
    if (storageSettings.isLocalOnly()) {
      return await localStorageService.uploadTranscript(content, filename);
    }
    
    // Otherwise use cloud storage
    const userId = await this.getUserId();
    
    // Validate content
    if (!content || typeof content !== 'string' || content.trim().length === 0) {
      throw new Error('Transcript content cannot be empty or invalid');
    }
    
    // Generate object path for Supabase Storage - treat transcripts as text content
    const objectPath = generateObjectPath(userId, 'text');
    
    console.log(`Uploading transcript of ${content.length} characters to Supabase Storage: ${objectPath}`);
    
    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .upload(objectPath, content, {
        contentType: getContentType('text'),
        upsert: true
      });

    if (error) {
      throw new Error(`Failed to upload transcript to Supabase Storage: ${error.message}`);
    }
    
    return {
      path: objectPath,
      fullUrl: objectPath
    };
  },

  async deleteContent(path: string): Promise<void> {
    // Check if this is a local path
    if (path.startsWith('local://')) {
      return await localStorageService.deleteContent(path);
    }
    
    // Use the path directly for Supabase Storage (no gs:// prefix conversion needed)
    const objectPath = path;
    
    console.log(`Deleting storage file: ${objectPath}`);
    
    try {
      // Delete from Supabase Storage
      const { error } = await supabase.storage
        .from('alma-uploads')
        .remove([objectPath]);
      
      if (error) {
        // Don't throw for not found errors - file might already be deleted
        if (error.message.includes('not found') || error.message.includes('does not exist')) {
          console.log(`File already deleted or doesn't exist: ${objectPath}`);
          return;
        }
        throw error;
      }
      
      console.log(`Successfully deleted storage file: ${objectPath}`);
    } catch (error) {
      console.error(`Failed to delete storage file ${objectPath}:`, error);
      // Don't throw - file deletion shouldn't block the overall delete operation
    }
  },

  async downloadContent(path: string): Promise<string> {
    // Check if this is a local path
    if (path.startsWith('local://')) {
      return await localStorageService.downloadContent(path);
    }

    console.log(`Downloading content from Supabase Storage: ${path}`);

    // Download from Supabase Storage
    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .download(path);

    if (error || !data) {
      throw new Error(`Failed to download content from Supabase Storage: ${error?.message || 'No data'}`);
    }

    // Convert Blob to text (React Native compatible)
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to read blob as text'));
        }
      };
      reader.onerror = () => reject(new Error('FileReader error'));
      reader.readAsText(data);
    });
  },

  async getSignedUrl(path: string, expiresIn: number = 3600): Promise<string> {
    // Check if this is a local path
    if (path.startsWith('local://')) {
      return await localStorageService.getSignedUrl(path, expiresIn);
    }

    // Get signed URL from Supabase Storage
    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .createSignedUrl(path, expiresIn);

    if (error) {
      throw new Error(`Failed to get signed URL from Supabase Storage: ${error.message}`);
    }

    return data.signedUrl;
  },

  /**
   * Get a signed URL for an arbitrary storage bucket/path combination.
   * Supports both local-only mode and Supabase buckets.
   */
  async getFileSignedUrl(
    bucket: string,
    path: string,
    expiresIn: number = 3600
  ): Promise<{ data: { signedUrl: string } | null; error: any }> {
    await storageSettings.loadSettings();

    const createLocalSignedUrl = async () => {
      try {
        const signedUrl = await localStorageService.getSignedUrl(path, expiresIn);
        return { data: { signedUrl }, error: null };
      } catch (error) {
        return { data: null, error };
      }
    };

    // Handle local paths explicitly
    if (path.startsWith('local://')) {
      return await createLocalSignedUrl();
    }

    // Respect local-only storage setting by avoiding cloud requests
    if (storageSettings.isLocalOnly()) {
      return await createLocalSignedUrl();
    }

    // Fall back to Supabase signed URL generation
    return await supabase.storage.from(bucket).createSignedUrl(path, expiresIn);
  },

  /**
   * Get authenticated audio URL from audio_content_id
   * Handles both local files and Supabase Storage paths
   */
  async getAudioUrl(audioContentId: string): Promise<string> {
    // Local file path - return as is
    if (audioContentId.startsWith('file://')) {
      return audioContentId;
    }

    // Supabase Storage path - get signed URL for authenticated access
    console.log('🔐 [STORAGE] Generating signed URL for:', audioContentId);
    const signedUrl = await this.getSignedUrl(audioContentId, 3600); // 1 hour expiry
    console.log('✅ [STORAGE] Signed URL generated (expires in 1 hour)');
    return signedUrl;
  },

  /**
   * Upload audio temporarily for cloud transcription (ephemeral)
   * Files uploaded here should be cleaned up after transcription
   */
  async uploadTemporaryAudio(audioUri: string, filename?: string): Promise<UploadResult> {
    const uploadStartTime = Date.now();
    console.log(`⏰ Uploading temporary audio for cloud transcription: ${audioUri}`);

    const userId = await this.getUserId();

    // Validate audio file
    if (!audioUri) {
      throw new Error('Audio URI is required');
    }

    // Generate temporary object path with timestamp for cleanup
    const timestamp = Date.now();
    const uuid = require('uuid').v4();
    const objectPath = `${userId}/temp-transcription/${timestamp}-${uuid}.m4a`;

    console.log(`Uploading temporary audio file to Supabase Storage: ${objectPath}`);

    // Read audio file
    let audioData: string | Uint8Array;
    let normalizedPath = audioUri;

    // Normalize file path
    if (audioUri.startsWith('file://')) {
      normalizedPath = audioUri.replace('file://', '');
    } else if (audioUri.startsWith('local://')) {
      normalizedPath = audioUri.replace('local://', '');
    }

    const readStartTime = Date.now();
    try {
      // Use new File API for binary files
      const file = new File(normalizedPath);
      if (!file.exists) {
        throw new Error(`Audio file not found: ${normalizedPath}`);
      }

      console.log(`📖 Reading audio file (${(file.size / 1024 / 1024).toFixed(1)}MB)...`);

      // Read as binary directly (much faster than base64 conversion for large files)
      audioData = await file.bytes();

      const readTime = Date.now() - readStartTime;
      console.log(`✅ Read complete in ${readTime}ms (${(file.size / readTime * 1000 / 1024 / 1024).toFixed(1)} MB/s)`);
    } catch (error) {
      throw new Error(`Failed to read temporary audio file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }

    // Upload to Supabase Storage with shorter expiry
    console.log(`📤 Starting upload to Supabase...`);
    const uploadChunkStartTime = Date.now();

    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .upload(objectPath, audioData, {
        contentType: getContentType('audio'),
        upsert: true
      });

    const uploadTime = Date.now() - uploadChunkStartTime;
    console.log(`✅ Upload complete in ${uploadTime}ms (${(audioData.length / uploadTime * 1000 / 1024 / 1024).toFixed(1)} MB/s)`);

    if (error) {
      throw new Error(`Failed to upload temporary audio to Supabase Storage: ${error.message}`);
    }

    const totalTime = Date.now() - uploadStartTime;
    console.log(`⏱️ Total upload time: ${totalTime}ms`);

    return {
      path: objectPath,
      fullUrl: objectPath
    };
  },

  /**
   * Upload WAV audio temporarily for cloud transcription (ephemeral)
   */
  async uploadTemporaryWav(audioUri: string, filename?: string): Promise<UploadResult> {
    console.log(`⏰ Uploading temporary WAV for cloud transcription: ${audioUri}`);

    const userId = await this.getUserId();

    // Validate audio file
    if (!audioUri) {
      throw new Error('Audio URI is required');
    }

    // Generate temporary object path with timestamp for cleanup
    const timestamp = Date.now();
    const uuid = require('uuid').v4();
    const objectPath = `${userId}/temp-transcription/${timestamp}-${uuid}.wav`;

    console.log(`Uploading temporary WAV file to Supabase Storage: ${objectPath}`);

    // Read WAV file
    let audioData: string | Uint8Array;
    let normalizedPath = audioUri;

    // Normalize file path
    if (audioUri.startsWith('file://')) {
      normalizedPath = audioUri.replace('file://', '');
    } else if (audioUri.startsWith('local://')) {
      normalizedPath = audioUri.replace('local://', '');
    }

    try {
      // Use new File API for binary files
      const file = new File(normalizedPath);
      if (!file.exists) {
        throw new Error(`WAV file not found: ${normalizedPath}`);
      }

      // Read as binary directly (much faster than base64 conversion for large files)
      audioData = await file.bytes();
    } catch (error) {
      throw new Error(`Failed to read temporary WAV file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
    
    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .upload(objectPath, audioData, {
        contentType: 'audio/wav',
        upsert: true
      });

    if (error) {
      throw new Error(`Failed to upload temporary WAV to Supabase Storage: ${error.message}`);
    }
    
    return {
      path: objectPath,
      fullUrl: objectPath
    };
  },

  /**
   * Clean up temporary audio files after transcription
   */
  async cleanupTemporaryAudio(tempPath: string): Promise<void> {
    try {
      console.log(`🧹 Cleaning up temporary audio file: ${tempPath}`);
      
      // Delete from Supabase Storage
      const { error } = await supabase.storage
        .from('alma-uploads')
        .remove([tempPath]);
      
      if (error) {
        // Don't throw for not found errors - file might already be deleted
        if (error.message.includes('not found') || error.message.includes('does not exist')) {
          console.log(`Temporary file already cleaned up: ${tempPath}`);
          return;
        }
        throw error;
      }
      
      console.log(`✅ Successfully cleaned up temporary audio file: ${tempPath}`);
    } catch (error) {
      console.error(`Failed to clean up temporary audio file ${tempPath}:`, error);
      // Don't throw - cleanup failures shouldn't block the overall process
    }
  },

  // ======== NEW CONTENT-ADDRESSABLE STORAGE METHODS ========

  /**
   * Upload content using content-addressable storage
   */
  async uploadByContentId(contentId: ContentId, content: string, mimeType: string = 'text/plain'): Promise<ContentUploadResult> {
    // Load storage settings
    await storageSettings.loadSettings();
    
    // Use local storage if in local-only mode
    if (storageSettings.isLocalOnly()) {
      const result = await localStorageService.storeTextContent(content, mimeType);
      return {
        contentId: result.contentId,
        cloudPath: `local://${result.path}`,
        fullUrl: `local://${result.path}`,
        size: result.size,
        mimeType: result.mimeType
      };
    }
    
    // Validate content ID
    if (!isValidContentId(contentId)) {
      throw new Error(`Invalid content ID: ${contentId}`);
    }
    
    // Upload to cloud storage
    const userId = await this.getUserId();
    
    // Generate content-based path
    const objectPath = generateContentBasedPath(userId, contentId, mimeType);
    
    // Check if content already exists (deduplication)
    try {
      const existingUrl = await this.getContentUrl(contentId);
      if (existingUrl) {
        console.log(`📦 Content already exists in cloud: ${shortContentId(contentId)}`);
        return {
          contentId,
          cloudPath: objectPath,
          fullUrl: objectPath,
          size: content.length,
          mimeType
        };
      }
    } catch {
      // Content doesn't exist, proceed with upload
    }
    
    console.log(`📦 Uploading content by ID: ${shortContentId(contentId)} -> ${objectPath}`);
    
    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .upload(objectPath, content, {
        contentType: mimeType,
        upsert: true
      });

    if (error) {
      throw new Error(`Failed to upload content to Supabase Storage: ${error.message}`);
    }
    
    return {
      contentId,
      cloudPath: objectPath,
      fullUrl: objectPath,
      size: content.length,
      mimeType
    };
  },

  /**
   * Upload file using content-addressable storage
   */
  async uploadFileByContentId(contentId: ContentId, fileUri: string, mimeType?: string, options?: { ephemeral?: boolean; forceCloud?: boolean }): Promise<ContentUploadResult> {
    // Detect if this is audio from extension (contentId includes extension)
    const { parseContentId } = await import('../utils/crypto');
    const parsed = parseContentId(contentId);
    const isAudio = parsed?.extension && ['wav', 'm4a', 'mp3', 'aac', 'ogg'].includes(parsed.extension);

    // Check if this is an audio file
    if (isAudio || mimeType?.startsWith('audio/')) {
      // Load storage and transcription settings to determine upload strategy
      await storageSettings.loadSettings();
      
      const { transcriptionSettings } = await import('./transcriptionSettings');
      await transcriptionSettings.loadSettings();
      
      const transcriptionMode = transcriptionSettings.getMode();
      const isLocalStorage = storageSettings.isLocalOnly();
      const isEphemeral = options?.ephemeral || false;
      const forceCloud = options?.forceCloud || false;
      
      // Decision logic for cloud audio upload
      const shouldUploadToCloud = forceCloud || 
        (transcriptionMode === 'cloud' && !isLocalStorage && !isEphemeral);
      
      if (!shouldUploadToCloud) {
        console.log(`💾 Using local storage for audio content: transcription=${transcriptionMode}, storage=${isLocalStorage ? 'local' : 'cloud'}, ephemeral=${isEphemeral}`);
        // Use local storage for audio files
        const result = await localStorageService.storeAudioContent(fileUri);
        return {
          contentId: result.contentId,
          cloudPath: `local://${result.path}`,
          fullUrl: `local://${result.path}`,
          size: result.size,
          mimeType: result.mimeType
        };
      }
      
      // Upload audio to cloud storage
      console.log(`☁️ Uploading audio content to cloud: ${shortContentId(contentId)}`);
    }
    
    // Load storage settings for all files
    await storageSettings.loadSettings();
    
    // Use local storage if in local-only mode
    if (storageSettings.isLocalOnly() && !options?.forceCloud) {
      if (isAudio || mimeType?.startsWith('audio/')) {
        const result = await localStorageService.storeAudioContent(fileUri);
        return {
          contentId: result.contentId,
          cloudPath: `local://${result.path}`,
          fullUrl: `local://${result.path}`,
          size: result.size,
          mimeType: result.mimeType
        };
      } else {
        const result = await localStorageService.storeTextContent('', mimeType || 'text/plain');
        return {
          contentId: result.contentId,
          cloudPath: `local://${result.path}`,
          fullUrl: `local://${result.path}`,
          size: result.size,
          mimeType: result.mimeType
        };
      }
    }
    
    // Proceed with cloud upload
    // Validate content ID
    if (!isValidContentId(contentId)) {
      throw new Error(`Invalid content ID: ${contentId}`);
    }
    
    const userId = await this.getUserId();
    
    // Generate content-based path
    const objectPath = generateContentBasedPath(userId, contentId, mimeType);
    
    // Check if content already exists (deduplication)
    try {
      const existingUrl = await this.getContentUrl(contentId);
      if (existingUrl) {
        console.log(`📦 File content already exists in cloud: ${shortContentId(contentId)}`);
        // Get file size for response
        const file = new File(fileUri);
        const size = file.size ?? 0;

        return {
          contentId,
          cloudPath: objectPath,
          fullUrl: objectPath,
          size,
          mimeType
        };
      }
    } catch {
      // Content doesn't exist, proceed with upload
    }

    console.log(`📦 Uploading file by content ID: ${shortContentId(contentId)} -> ${objectPath}`);

    // Read file data
    let fileData: string | Uint8Array;
    let normalizedPath = fileUri;

    // Normalize file path
    if (fileUri.startsWith('file://')) {
      normalizedPath = fileUri.replace('file://', '');
    } else if (fileUri.startsWith('local://')) {
      normalizedPath = fileUri.replace('local://', '');
    }

    try {
      // Use new File API for binary files
      const file = new File(normalizedPath);
      if (!file.exists) {
        throw new Error(`File not found: ${normalizedPath}`);
      }

      // Detect binary files from extension or MIME type
      const isBinary = isAudio ||
        mimeType?.startsWith('audio/') ||
        mimeType?.startsWith('image/') ||
        mimeType === 'application/pdf' ||
        parsed?.extension && ['wav', 'm4a', 'mp3', 'aac', 'ogg', 'jpg', 'jpeg', 'png', 'pdf'].includes(parsed.extension);

      if (isBinary) {
        // Read binary files directly as Uint8Array (much faster than base64 conversion)
        fileData = await file.bytes();
      } else {
        // Read text files as UTF8
        fileData = await file.text();
      }
    } catch (error) {
      throw new Error(`Failed to read file: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
    
    // Determine MIME type if not provided
    const finalMimeType = mimeType || (parsed?.extension ? getExtensionToMimeType(parsed.extension) : 'application/octet-stream');

    function getExtensionToMimeType(ext: string): string {
      const mimeTypes: Record<string, string> = {
        'txt': 'text/plain',
        'md': 'text/markdown',
        'json': 'application/json',
        'm4a': 'audio/mp4',
        'mp3': 'audio/mpeg',
        'wav': 'audio/wav',
        'aac': 'audio/aac',
        'ogg': 'audio/ogg',
        'pdf': 'application/pdf',
        'jpg': 'image/jpeg',
        'jpeg': 'image/jpeg',
        'png': 'image/png',
        'mp4': 'video/mp4'
      };
      return mimeTypes[(ext || '').toLowerCase()] || 'application/octet-stream';
    }

    // Upload to Supabase Storage
    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .upload(objectPath, fileData, {
        contentType: finalMimeType,
        upsert: true
      });

    if (error) {
      throw new Error(`Failed to upload file to Supabase Storage: ${error.message}`);
    }

    // Get file size for response
    const file = new File(normalizedPath);
    const size = file.size ?? 0;

    return {
      contentId,
      cloudPath: objectPath,
      fullUrl: objectPath,
      size,
      mimeType: finalMimeType
    };
  },

  /**
   * Download content by content ID
   */
  async downloadByContentId(contentId: ContentId, mimeType: string = 'text/plain'): Promise<string> {
    if (!isValidContentId(contentId)) {
      throw new Error(`Invalid content ID: ${contentId}`);
    }

    // Try local storage first
    try {
      if (await localStorageService.hasContent(contentId)) {
        return await localStorageService.retrieveContent(contentId);
      }
    } catch (error) {
      console.warn(`Failed to retrieve content locally: ${shortContentId(contentId)}`, error);
    }

    // Try cloud storage with correct mime type
    const userId = await this.getUserId();
    const objectPath = this.getContentPath(userId, contentId, mimeType);

    console.log(`📦 Downloading content by ID: ${shortContentId(contentId)} from ${objectPath}`);

    // Download from Supabase Storage
    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .download(objectPath);

    if (error || !data) {
      throw new Error(`Failed to download content from Supabase Storage: ${error?.message || 'No data'}`);
    }

    // Convert Blob to text (React Native compatible)
    const content = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        if (typeof reader.result === 'string') {
          resolve(reader.result);
        } else {
          reject(new Error('Failed to read blob as text'));
        }
      };
      reader.onerror = () => reject(new Error('FileReader error'));
      reader.readAsText(data);
    });

    // Save downloaded content to local storage for future use
    try {
      const { contentStorage } = await import('./contentStorage');
      await contentStorage.storeText(content);
      console.log(`💾 Cached downloaded content locally: ${shortContentId(contentId)}`);
    } catch (cacheError) {
      console.warn(`⚠️ Failed to cache content locally: ${shortContentId(contentId)}`, cacheError);
      // Don't throw - return content even if caching fails
    }

    return content;
  },

  /**
   * Get cloud storage URL for content ID
   */
  async getContentUrl(contentId: ContentId): Promise<string | null> {
    if (!isValidContentId(contentId)) {
      return null;
    }

    const userId = await this.getUserId();
    const objectPath = this.getContentPath(userId, contentId);
    
    try {
      // Check if file exists in Supabase Storage by attempting to get info
      const { data, error } = await supabase.storage
        .from('alma-uploads')
        .list(objectPath.substring(0, objectPath.lastIndexOf('/')), {
          search: objectPath.substring(objectPath.lastIndexOf('/') + 1)
        });
      
      if (error || !data || data.length === 0) {
        return null; // Content doesn't exist in Supabase Storage
      }
      
      // Content exists in Supabase Storage
      return objectPath;
    } catch {
      return null;
    }
  },

  /**
   * Generate content path for a content ID (utility method)
   */
  getContentPath(userId: string, contentId: ContentId, mimeType: string = 'text/plain'): string {
    return generateContentBasedPath(userId, contentId, mimeType);
  },

  /**
   * Delete content by content ID
   */
  async deleteByContentId(contentId: ContentId): Promise<boolean> {
    if (!isValidContentId(contentId)) {
      return false;
    }

    let deleted = false;

    // Delete from local storage
    try {
      deleted = await localStorageService.deleteStoredContent(contentId) || deleted;
    } catch (error) {
      console.warn(`Failed to delete content locally: ${shortContentId(contentId)}`, error);
    }

    // Delete from cloud storage
    try {
      const userId = await this.getUserId();
      const objectPath = this.getContentPath(userId, contentId);
      
      // Use storage signer to delete (if available) or skip
      console.log(`📦 Would delete content from cloud: ${shortContentId(contentId)}`);
      // Note: Actual cloud deletion would require implementing delete in storage signer
      
    } catch (error) {
      console.warn(`Failed to delete content from cloud: ${shortContentId(contentId)}`, error);
    }

    return deleted;
  },

  /**
   * Download content by content ID only
   * No fallbacks - content must exist via content ID
   */
  async downloadContentById(contentId: ContentId, mimeType: string = 'text/plain'): Promise<string> {
    if (!isValidContentId(contentId)) {
      throw new Error(`Invalid content ID: ${contentId}`);
    }

    console.log(`📦 Loading content by ID: ${shortContentId(contentId)}`);
    return await this.downloadByContentId(contentId, mimeType);
  },

  /**
   * Download audio file by content ID and save locally
   * Returns local file path
   */
  async downloadAudioById(contentId: ContentId): Promise<string> {
    console.log(`🔍 [DOWNLOAD-AUDIO] Starting download for contentId: ${contentId}`);

    if (!isValidContentId(contentId)) {
      throw new Error(`Invalid content ID: ${contentId}`);
    }

    const { contentStorage } = await import('./contentStorage');

    // Check if already exists locally
    try {
      const localInfo = await contentStorage.getContentInfo(contentId);
      console.log(`🔍 [DOWNLOAD-AUDIO] Local info lookup result:`, localInfo);
      if (localInfo) {
        const file = new File(localInfo.path);
        if (file.exists) {
          console.log(`📦 [DOWNLOAD-AUDIO] Audio already exists locally: ${localInfo.path}`);
          return localInfo.path;
        } else {
          console.log(`⚠️ [DOWNLOAD-AUDIO] Manifest entry exists but file missing: ${localInfo.path}`);
        }
      }
    } catch (error) {
      console.warn(`⚠️ [DOWNLOAD-AUDIO] Failed to check local audio:`, error);
    }

    // Download from cloud storage using contentId (which includes extension)
    const userId = await this.getUserId();
    const objectPath = this.getContentPath(userId, contentId);

    console.log(`📥 [DOWNLOAD-AUDIO] Downloading from cloud`);
    console.log(`   ContentId: ${contentId}`);
    console.log(`   Cloud path: ${objectPath}`);

    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .download(objectPath);

    if (error || !data) {
      throw new Error(`Failed to download audio from cloud: ${error?.message || 'No data received'}`);
    }

    console.log(`✅ Downloaded audio by ID: ${shortContentId(contentId)} from ${objectPath}`);

    // Extract extension from contentId to use correct temp file extension
    const { parseContentId } = await import('../utils/crypto');
    const parsed = parseContentId(contentId);
    const extension = parsed?.extension || 'm4a';

    // Save to temporary file first with correct extension
    const tempPath = `${Paths.cache.uri}temp-audio-${Date.now()}.${extension}`;

    // In React Native, data is already a Blob, convert to base64
    let base64: string;
    if (data.arrayBuffer) {
      // Browser environment
      const arrayBuffer = await data.arrayBuffer();
      base64 = this.arrayBufferToBase64(new Uint8Array(arrayBuffer));
    } else {
      // React Native - use FileReader
      base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64String = (reader.result as string).split(',')[1];
          resolve(base64String);
        };
        reader.onerror = reject;
        reader.readAsDataURL(data);
      });
    }

    // Write file using new File API
    const tempFile = new File(tempPath);
    await tempFile.write(base64, { encoding: 'base64' });

    // Store using content-addressable storage
    const result = await localStorageService.storeAudioContent(tempPath);

    // Delete temp file
    await tempFile.delete();

    // Verify content ID matches
    if (result.contentId !== contentId) {
      console.warn(`⚠️ Content ID mismatch: expected ${shortContentId(contentId)}, got ${shortContentId(result.contentId)}`);
    }

    console.log(`✅ Audio downloaded and saved locally: ${result.path}`);
    return result.path;
  },

  /**
   * Download photo file by content ID and save locally
   * Returns local file path
   */
  async downloadPhotoById(contentId: ContentId): Promise<string> {
    console.log(`🔍 [DOWNLOAD-PHOTO] Starting download for contentId: ${contentId}`);

    if (!isValidContentId(contentId)) {
      throw new Error(`Invalid content ID: ${contentId}`);
    }

    const { contentStorage } = await import('./contentStorage');

    // Check if already exists locally
    try {
      const localInfo = await contentStorage.getContentInfo(contentId);
      if (localInfo) {
        const file = new File(localInfo.path);
        if (file.exists) {
          console.log(`📦 [DOWNLOAD-PHOTO] Photo already exists locally: ${localInfo.path}`);
          return localInfo.path;
        } else {
          console.log(`⚠️ [DOWNLOAD-PHOTO] Manifest entry exists but file missing: ${localInfo.path}`);
        }
      }
    } catch (error) {
      console.warn(`⚠️ [DOWNLOAD-PHOTO] Failed to check local photo:`, error);
    }

    // Download from cloud storage using contentId (which includes extension)
    const userId = await this.getUserId();
    const objectPath = this.getContentPath(userId, contentId, 'image/jpeg');

    console.log(`📥 [DOWNLOAD-PHOTO] Downloading from cloud`);
    console.log(`   ContentId: ${contentId}`);
    console.log(`   Cloud path: ${objectPath}`);

    const { data, error } = await supabase.storage
      .from('alma-uploads')
      .download(objectPath);

    if (error || !data) {
      // If photo doesn't exist in cloud, it may not have been uploaded yet
      const errorMsg = error?.message || 'No data';
      console.warn(`⚠️ [DOWNLOAD-PHOTO] Photo not found in cloud (${errorMsg})`);
      console.log(`   This can happen if:`);
      console.log(`   - Photo was created in local-only mode`);
      console.log(`   - Photo upload failed during sync`);
      console.log(`   - Photo was deleted from cloud but DB still references it`);
      throw new Error(`Photo not found in cloud storage: ${contentId}`);
    }

    console.log(`✅ Downloaded photo by ID: ${shortContentId(contentId)} from ${objectPath}`);

    // Extract extension from contentId to use correct temp file extension
    const { parseContentId } = await import('../utils/crypto');
    const parsed = parseContentId(contentId);
    const extension = parsed?.extension || 'jpg';

    // Save to temporary file first with correct extension
    // Use document directory with a temp subfolder for cache-like behavior
    const tempDir = `${Paths.document.uri}temp/`;
    const tempDirObj = new Directory(tempDir);
    try {
      if (!tempDirObj.exists) {
        await tempDirObj.create();
      }
    } catch (e) {
      console.warn('⚠️ Failed to create temp directory:', e);
    }

    const tempPath = `${tempDir}temp-photo-${Date.now()}.${extension}`;

    // In React Native, data is already a Blob, convert to base64
    let base64: string;
    if (data.arrayBuffer) {
      // Browser environment
      const arrayBuffer = await data.arrayBuffer();
      base64 = this.arrayBufferToBase64(new Uint8Array(arrayBuffer));
    } else {
      // React Native - use FileReader
      base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const base64String = (reader.result as string).split(',')[1];
          resolve(base64String);
        };
        reader.onerror = reject;
        reader.readAsDataURL(data);
      });
    }

    // Write file using new File API
    const tempFile = new File(tempPath);
    try {
      await tempFile.write(base64, { encoding: 'base64' });
      console.log(`✅ Temp photo file created: ${tempPath}`);
    } catch (writeError) {
      console.error('❌ Failed to write temp photo file:', writeError);
      throw new Error(`Failed to write temporary photo file: ${writeError}`);
    }

    // Check if photo already exists in content storage (prevents duplicate errors)
    const existingInfo = await contentStorage.getContentInfo(contentId);
    if (existingInfo) {
      try {
        const file = new File(existingInfo.path);
        if (file.exists) {
          console.log(`📦 [DOWNLOAD-PHOTO] Photo already in storage, skipping store`);
          await tempFile.delete();
          return existingInfo.path;
        }
      } catch (e) {
        // File doesn't exist, proceed with storing
      }
    }

    // Store using content-addressable storage (use storeFile for images)
    let result;
    try {
      result = await contentStorage.storeFile(tempPath, {
        mimeType: 'image/jpeg'
      });
    } catch (storeError) {
      // Always clean up temp file, even on error
      try {
        if (tempFile.exists) {
          await tempFile.delete();
          console.log(`🗑️ Cleaned up temp file: ${tempPath}`);
        }
      } catch (deleteError) {
        console.warn(`⚠️ Failed to delete temp file ${tempPath}:`, deleteError);
      }

      // Handle duplicate file error
      const errorMessage = storeError instanceof Error ? storeError.message : String(storeError);
      if (errorMessage.includes('DUPLICATE_FILE:')) {
        console.log(`📦 [DOWNLOAD-PHOTO] Photo already stored, recovering manifest entry`);
        const localPath = `${Paths.document.uri}content/${contentId}`;
        const recovered = await contentStorage.recoverDuplicateFile(contentId, localPath);

        if (recovered) {
          console.log(`✅ [DOWNLOAD-PHOTO] Recovered duplicate photo: ${recovered.path}`);
          return recovered.path;
        }
      }

      // Re-throw if we couldn't recover
      throw storeError;
    }

    // Delete temp file after successful store
    try {
      if (tempFile.exists) {
        await tempFile.delete();
        console.log(`🗑️ Cleaned up temp file: ${tempPath}`);
      }
    } catch (deleteError) {
      console.warn(`⚠️ Failed to delete temp file ${tempPath}:`, deleteError);
      // Don't re-throw, temp cleanup is not critical
    }

    // Verify content ID matches
    if (result.contentId !== contentId) {
      console.warn(`⚠️ Content ID mismatch: expected ${shortContentId(contentId)}, got ${shortContentId(result.contentId)}`);
    }

    console.log(`✅ Photo downloaded and saved locally: ${result.path}`);
    return result.path;
  },

  /**
   * Helper: Convert ArrayBuffer to base64
   */
  arrayBufferToBase64(buffer: Uint8Array): string {
    let binary = '';
    const len = buffer.byteLength;
    for (let i = 0; i < len; i++) {
      binary += String.fromCharCode(buffer[i]);
    }
    return btoa(binary);
  },

  /**
   * Get content optimized for AI processing
   * Automatically compresses and caches content on first use
   */
  async getContentForAI(
    sourceId: string,
    onCompressionStart?: () => void
  ): Promise<string> {
    console.log(`🤖 [GET-CONTENT-AI] Fetching AI-optimized content for source: ${sourceId}`);

    // Check if this source is already being compressed
    if (compressionInProgress.has(sourceId)) {
      console.log(`⏳ [GET-CONTENT-AI] Compression already in progress for ${sourceId}, waiting for it to complete...`);
      try {
        const result = await compressionInProgress.get(sourceId);
        console.log(`✅ [GET-CONTENT-AI] Using result from concurrent compression attempt`);
        return result;
      } catch (error) {
        console.error(`❌ [GET-CONTENT-AI] Concurrent compression failed:`, error);
        throw error;
      }
    }

    // Check storage mode
    const isLocalMode = storageSettings.isLocalOnly();

    // Create the main work as a promise and store it to prevent race conditions
    const compressionPromise = (async () => {
      // Fetch source metadata
      let source: any;

      if (isLocalMode) {
        // In local-only mode, load directly from local storage to get full source with compressed_content_id
        console.log(`📦 [GET-CONTENT-AI] Loading source from local storage (local-only mode)`);
        source = await localStorageService.loadSourceMetadata(sourceId);
        if (!source) {
          throw new Error(`Source not found in local storage: ${sourceId}`);
        }
      } else {
        // In cloud mode, try cloud first, fall back to local
        try {
          // Try cloud database first
          const { data, error } = await supabase
            .from('sources')
            .select('id, content_id, compressed_content_id, user_id')
            .eq('id', sourceId)
            .single();

          if (!error && data) {
            source = data;
          } else {
            throw error || new Error('Source not found in cloud');
          }
        } catch (cloudError) {
          console.warn(`⚠️ [GET-CONTENT-AI] Cloud fetch failed, trying local storage:`, cloudError);
          // Fall back to local storage
          source = await localStorageService.loadSourceMetadata(sourceId);
          if (!source) {
            throw new Error(`Source not found in cloud or local storage: ${sourceId}`);
          }
        }
      }

      // If compressed version exists, use it
      if (source.compressed_content_id) {
        console.log(`🤖 [GET-CONTENT-AI] Using existing compressed content: ${shortContentId(source.compressed_content_id)}`);
        const content = await this.downloadByContentId(source.compressed_content_id);
        console.log(`✅ [GET-CONTENT-AI] Retrieved ${content.length} chars (compressed)`);
        return content;
      }

      // In cloud mode, check local metadata as fallback if cloud DB doesn't have compressed_content_id
      // This handles the case where compression succeeded but cloud DB update failed
      if (!isLocalMode) {
        try {
          const localMetadata = await localStorageService.loadSourceMetadata(sourceId);
          if (localMetadata?.compressed_content_id) {
            console.log(`🤖 [GET-CONTENT-AI] Found compressed content in local metadata fallback: ${shortContentId(localMetadata.compressed_content_id)}`);
            try {
              const content = await this.downloadByContentId(localMetadata.compressed_content_id);
              console.log(`✅ [GET-CONTENT-AI] Retrieved ${content.length} chars from fallback (compressed)`);

              // Try to sync cloud DB with the found compressed_content_id
              const { error: syncError } = await supabase
                .from('sources')
                .update({ compressed_content_id: localMetadata.compressed_content_id })
                .eq('id', sourceId);

              if (syncError) {
                console.warn(`⚠️ [GET-CONTENT-AI] Failed to sync compressed_content_id to cloud:`, syncError);
              } else {
                console.log(`✅ [GET-CONTENT-AI] Synced compressed_content_id to cloud database`);
              }

              return content;
            } catch (downloadError) {
              console.warn(`⚠️ [GET-CONTENT-AI] Failed to download fallback compressed content, will recompress:`, downloadError);
            }
          }
        } catch (fallbackError) {
          console.warn(`⚠️ [GET-CONTENT-AI] Failed to check local metadata fallback:`, fallbackError);
        }
      }

      // No compressed version exists anywhere - compress now and cache it
      console.log(`📦 [GET-CONTENT-AI] No compressed version found, compressing now...`);

      // Retrieve original content
      let originalContent: string;

      if (isLocalMode) {
        // In local-only mode, try local first, then fall back to cloud
        console.log(`📦 [GET-CONTENT-AI] Loading original content (local-only mode)`);

        // Try local first if content_id exists
        if (source.content_id) {
          try {
            console.log(`📦 [GET-CONTENT-AI] Attempting to load from local storage: ${shortContentId(source.content_id)}`);
            originalContent = await localStorageService.retrieveContent(source.content_id);
            console.log(`✅ [GET-CONTENT-AI] Content loaded from local storage`);
          } catch (localError) {
            console.warn(`⚠️ [GET-CONTENT-AI] Failed to load from local storage, trying cloud:`, localError);
            // Fall through to cloud fallback below
            originalContent = null;
          }
        }

        // If local failed or content_id doesn't exist, try cloud
        if (!originalContent) {
          console.log(`📦 [GET-CONTENT-AI] Attempting to load from cloud fixed path`);
          const userId = source.user_id || await this.getUserId();
          const sourcePath = `${userId}/sources/${sourceId}.txt`;

          try {
            const { data: urlData, error: urlError } = await supabase.storage
              .from('alma-uploads')
              .createSignedUrl(sourcePath, 60);

            if (urlError || !urlData?.signedUrl) {
              throw new Error(`Failed to get content URL: ${urlError?.message || 'No URL returned'}`);
            }

            const response = await fetch(urlData.signedUrl);
            if (!response.ok) {
              throw new Error(`Failed to fetch content: ${response.status}`);
            }

            originalContent = await response.text();
            console.log(`✅ [GET-CONTENT-AI] Content loaded from cloud, syncing to local...`);

            // Sync to local storage by storing the content
            const syncResult = await localStorageService.storeTextContent(originalContent, 'text/plain');
            console.log(`✅ [GET-CONTENT-AI] Content synced to local with ID: ${shortContentId(syncResult.contentId)}`);

            // Update source metadata with the synced content_id
            source.content_id = syncResult.contentId;
            await localStorageService.saveSourceMetadata(source);
            console.log(`✅ [GET-CONTENT-AI] Updated local metadata with synced content_id`);
          } catch (cloudError) {
            console.error(`❌ [GET-CONTENT-AI] Failed to load from cloud:`, cloudError);
            throw new Error(`No content found for source in local or cloud storage: ${sourceId}`);
          }
        }
      } else {
        // In cloud mode, try cloud first, fall back to local
        try {
          // Try cloud using fixed path: userId/sources/{sourceId}.txt
          const userId = source.user_id || await this.getUserId();
          const sourcePath = `${userId}/sources/${sourceId}.txt`;

          console.log(`📦 [GET-CONTENT-AI] Downloading from cloud fixed path: ${sourcePath}`);

          const { data: urlData, error: urlError } = await supabase.storage
            .from('alma-uploads')
            .createSignedUrl(sourcePath, 60);

          if (urlError || !urlData?.signedUrl) {
            throw new Error(`Failed to get content URL: ${urlError?.message || 'No URL returned'}`);
          }

          const response = await fetch(urlData.signedUrl);
          if (!response.ok) {
            throw new Error(`Failed to fetch content: ${response.status}`);
          }

          originalContent = await response.text();
        } catch (cloudError) {
          console.warn(`⚠️ [GET-CONTENT-AI] Cloud content fetch failed, trying local storage:`, cloudError);

          // Fall back to local storage via content_id
          if (source.content_id) {
            try {
              originalContent = await localStorageService.retrieveContent(source.content_id);
            } catch (error) {
              console.warn(`⚠️ [GET-CONTENT-AI] Failed to load via content_id:`, error);
              throw new Error(`No content found for source in cloud or local storage: ${sourceId}`);
            }
          } else {
            throw new Error(`No content_id found for source and cloud fetch failed: ${sourceId}`);
          }
        }
      }

      console.log(`📦 [GET-CONTENT-AI] Original content: ${originalContent.length} chars`);

      // Check if content is below compression threshold
      const COMPRESSION_THRESHOLD = 8000;

      if (originalContent.length < COMPRESSION_THRESHOLD) {
        console.log(`📦 [GET-CONTENT-AI] Content is ${originalContent.length} chars, below threshold of ${COMPRESSION_THRESHOLD}, skipping compression`);
        return originalContent;
      }

      // Compress using DeepSeek
      console.log(`📦 [GET-CONTENT-AI] Content is ${originalContent.length} chars, above threshold of ${COMPRESSION_THRESHOLD}, compressing...`);

      // Notify caller that compression is starting
      if (onCompressionStart) {
        onCompressionStart();
      }

      const { api } = await import('./api');
      const compressionResult = await api.compressContent(originalContent);

      if ('error' in compressionResult) {
        console.error(`❌ [GET-CONTENT-AI] Compression failed after multiple attempts:`, compressionResult.error);
        throw new Error(compressionResult.error || 'Failed to compress content');
      }

      const compressedContent = compressionResult.compressed;
      if (compressionResult.wasTruncated) {
        console.log(`⚠️  [GET-CONTENT-AI] Content was truncated at ${compressionResult.stats.truncatedAt} chars, then compressed to ${compressedContent.length} chars`);
      } else {
        console.log(`📦 [GET-CONTENT-AI] Compressed to ${compressedContent.length} chars (${compressionResult.stats.compressionRatio} reduction)`);
      }

      // Store compressed content locally
      const compressedResult = await localStorageService.storeTextContent(compressedContent, 'text/plain');
      const compressedContentId = compressedResult.contentId;

      // Upload to cloud if in cloud mode
      if (!isLocalMode) {
        try {
          await this.uploadByContentId(compressedContentId, compressedContent, 'text/plain');
          console.log(`✅ [GET-CONTENT-AI] Compressed content uploaded to cloud: ${shortContentId(compressedContentId)}`);
        } catch (uploadError) {
          console.error(`❌ [GET-CONTENT-AI] Failed to upload compressed content to cloud:`, uploadError);
          // Clean up local storage on cloud upload failure
          try {
            await localStorageService.deleteContent(compressedContentId);
            console.log(`🧹 [GET-CONTENT-AI] Cleaned up local storage after cloud upload failure`);
          } catch (cleanupError) {
            console.warn(`⚠️ [GET-CONTENT-AI] Failed to clean up local storage:`, cleanupError);
          }
          throw uploadError;
        }
      }

      // Update source with compressed_content_id
      try {
        if (isLocalMode) {
          // Update local metadata
          source.compressed_content_id = compressedContentId;
          await localStorageService.saveSourceMetadata(source);
          console.log(`✅ [GET-CONTENT-AI] Updated local metadata with compressed_content_id: ${shortContentId(compressedContentId)}`);
        } else {
          // In cloud mode: Always save to local metadata first as backup
          source.compressed_content_id = compressedContentId;
          await localStorageService.saveSourceMetadata(source);
          console.log(`✅ [GET-CONTENT-AI] Updated local metadata backup with compressed_content_id: ${shortContentId(compressedContentId)}`);

          // Then update cloud database
          const { error: updateError } = await supabase
            .from('sources')
            .update({ compressed_content_id: compressedContentId })
            .eq('id', sourceId);

          if (updateError) {
            console.error(`⚠️ [GET-CONTENT-AI] Failed to update cloud database:`, updateError);
            console.log(`ℹ️ [GET-CONTENT-AI] Compressed content is cached locally and can be retrieved on next attempt`);
          } else {
            console.log(`✅ [GET-CONTENT-AI] Updated cloud database with compressed_content_id: ${shortContentId(compressedContentId)}`);
          }
        }
      } catch (metadataError) {
        console.error(`❌ [GET-CONTENT-AI] Failed to update metadata:`, metadataError);
        throw metadataError;
      }

      console.log(`✅ [GET-CONTENT-AI] Compressed content cached with ID: ${shortContentId(compressedContentId)}`);
      return compressedContent;
    })();

    try {
      // Store the promise to handle concurrent requests
      compressionInProgress.set(sourceId, compressionPromise);
      const result = await compressionPromise;
      return result;
    } catch (error) {
      console.error(`❌ [GET-CONTENT-AI] Failed to get content for AI:`, error);
      throw error;
    } finally {
      // Clean up the in-progress tracker
      compressionInProgress.delete(sourceId);
    }
  },

  // Local storage service for offline functionality
  localStorage: localStorageService,
};
