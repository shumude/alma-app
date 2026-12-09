import { api } from './api';
import { transcriptionSettings } from './transcriptionSettings';
import { storageService } from './storage';
import { localStorageService } from './localStorage';
import { storageSettings } from './storageSettings';
import { whisperService, WhisperTranscriptionProgress, WhisperTranscriptionResult } from './whisperService';
import { File } from 'expo-file-system';
import { isApiError } from '../types';
import { cleanTranscriptText } from '../utils/textCleanup';

export interface TranscriptionProgress {
  progress: number;
  status: 'initializing' | 'downloading' | 'loading_model' | 'transcribing' | 'complete' | 'failed';
  message: string;
}

export interface TranscriptionResult {
  success: boolean;
  transcript?: string;
  jobId?: string; // Now stores predictionId from convert-and-transcribe endpoint
  error?: string;
  tempFilePath?: string; // For cleanup after cloud transcription
}

class TranscriptionManager {
  private progressCallback?: (progress: TranscriptionProgress) => void;
  private abortController?: AbortController;

  /**
   * Set progress callback for UI updates
   */
  setProgressCallback(callback: (progress: TranscriptionProgress) => void) {
    this.progressCallback = callback;
  }

  /**
   * Clear progress callback
   */
  clearProgressCallback() {
    this.progressCallback = undefined;
  }

  /**
   * Main transcription method - routes to local or cloud based on settings
   */
  async transcribe(
    audioPath: string,
    sourceId?: string,
    options?: { ephemeral?: boolean }
  ): Promise<TranscriptionResult> {
    try {
      // Load current settings
      const settings = await transcriptionSettings.loadSettings();
      const storageConfig = await storageSettings.loadSettings();
      
      console.log('🎯 [TranscriptionManager] Starting transcription:', {
        mode: settings.mode,
        audioPath,
        sourceId,
        ephemeral: options?.ephemeral || false
      });

      if (settings.mode === 'local') {
        return await this.transcribeLocal(audioPath);
      } else {
        // Cloud transcription with potential ephemeral upload
        return await this.transcribeInCloud(audioPath, options);
      }
    } catch (error) {
      console.error('❌ [TranscriptionManager] Transcription failed:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Transcription failed'
      };
    }
  }

  /**
   * Transcribe using local WhisperKit
   */
  async transcribeLocal(audioPath: string): Promise<TranscriptionResult> {
    try {
      console.log('🏠 [TranscriptionManager] Starting local transcription with engine: whisper');

      // Use WhisperKit
      whisperService.setProgressCallback((whisperProgress: WhisperTranscriptionProgress) => {
        console.log('📡 [TranscriptionManager] Received whisper progress:', {
          progress: whisperProgress.progress,
          status: whisperProgress.status,
          message: whisperProgress.message
        });
        this.progressCallback?.({
          progress: whisperProgress.progress,
          status: whisperProgress.status,
          message: whisperProgress.message
        });
      });

      console.log('📞 [TranscriptionManager] Calling whisperService.transcribe()');
      const result = await whisperService.transcribe(audioPath);
      console.log('✅ [TranscriptionManager] whisperService.transcribe() returned');
      whisperService.clearCallbacks();

      if (result.success && result.transcript) {
        console.log('✅ [TranscriptionManager] Whisper transcription completed');
        console.log('📝 [TranscriptionManager] Raw transcript:', result.transcript);
        const cleanedTranscript = cleanTranscriptText(result.transcript);
        console.log('📝 [TranscriptionManager] Cleaned transcript:', cleanedTranscript);

        // If cleaning removed all content (e.g., "[Inaudible]"), use a placeholder
        const finalTranscript = cleanedTranscript.trim() || '[No speech detected]';
        console.log('📝 [TranscriptionManager] Final transcript:', finalTranscript);

        return {
          success: true,
          transcript: finalTranscript
        };
      } else {
        throw new Error(result.error || 'Whisper transcription failed');
      }
    } catch (error) {
      console.error('❌ [TranscriptionManager] Local transcription error:', error);
      whisperService.clearCallbacks();
      
      this.progressCallback?.({
        progress: 0,
        status: 'failed',
        message: 'Local transcription failed'
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Local transcription failed'
      };
    }
  }

  /**
   * Transcribe using cloud convert-and-transcribe endpoint
   * Handles both temporary and permanent audio uploads
   * NOTE: Temporarily disabled permanent audio uploads (only using temporary uploads)
   */
  async transcribeInCloud(
    audioPath: string,
    options?: { ephemeral?: boolean }
  ): Promise<TranscriptionResult> {
    let tempFilePath: string | undefined; // Declare outside try block for cleanup access

    try {
      this.progressCallback?.({
        progress: 0.1,
        status: 'initializing',
        message: 'Preparing cloud transcription...'
      });

      let bucket = 'alma-uploads';
      let path = '';

      // Determine if we need to upload to cloud storage first
      if (audioPath.startsWith('gs://') || (!audioPath.startsWith('local://') && !audioPath.startsWith('file://') && !audioPath.startsWith('/'))) {
        // Already in cloud storage - extract bucket and path
        console.log('🔗 File already in cloud storage:', audioPath);

        if (audioPath.startsWith('gs://')) {
          // Handle legacy gs:// format
          const pathParts = audioPath.replace('gs://alma-uploads/', '');
          path = pathParts;
        } else {
          // Already a path in the bucket
          path = audioPath;
        }
      } else {
        // Local file - need to upload to cloud first for cloud transcription
        let localPath = audioPath;

        // Normalize path formats
        if (audioPath.startsWith('local://')) {
          localPath = audioPath.replace('local://', '');
        } else if (audioPath.startsWith('file://')) {
          localPath = audioPath.replace('file://', '');
        }

        // Verify file exists
        const audioFile = new File(localPath);
        if (!audioFile.exists) {
          throw new Error(`Audio file not found: ${localPath}`);
        }

        console.log('📤 Uploading local file for cloud transcription:', localPath);

        this.progressCallback?.({
          progress: 0.2,
          status: 'initializing',
          message: 'Uploading audio for cloud transcription...'
        });

        // Load settings to determine upload strategy
        const storageConfig = await storageSettings.loadSettings();
        const isEphemeral = options?.ephemeral || false;
        const isLocalStorage = storageConfig.mode === 'local';

        let uploadResult: any;

        // TEMPORARILY DISABLED: Only use temporary uploads, no permanent audio storage
        console.log('⏰ Using temporary upload for transcription (permanent audio uploads disabled)');
        uploadResult = await storageService.uploadTemporaryAudio(localPath);
        tempFilePath = uploadResult.path;

        path = uploadResult.path;
      }

      this.progressCallback?.({
        progress: 0.6,
        status: 'transcribing',
        message: 'Starting cloud transcription...'
      });

      console.log('☁️ Starting convert-and-transcribe with bucket/path:', { bucket, path });
      
      // Use the new convert-and-transcribe endpoint
      const transcribeResult = await api.convertAndTranscribe(
        { bucket, path },
        { 
          format: 'wav',
          mode: 'sync', // Use sync mode for immediate results
          replicate: {
            input: {
              task: 'transcribe'
            }
          }
        }
      );

      if (isApiError(transcribeResult)) {
        throw new Error(transcribeResult.error || 'Failed to start transcription');
      }

      if (transcribeResult.ok) {
        if (transcribeResult.status === 'succeeded' && transcribeResult.output?.text) {
          // Immediate success with transcript
          console.log('✅ Convert-and-transcribe completed successfully');

          // Clean up temporary file if it exists
          if (tempFilePath) {
            console.log('🧹 Cleaning up temporary file after successful transcription');
            await storageService.cleanupTemporaryAudio(tempFilePath);
          }

          // Clean up converted file from transcoded/ folder
          if (transcribeResult.convert?.path) {
            console.log('🧹 Cleaning up converted file:', transcribeResult.convert.path);
            await storageService.deleteContent(transcribeResult.convert.path);
          }

          console.log('📝 [TranscriptionManager] Raw cloud transcript:', transcribeResult.output.text);
          const cleanedTranscript = cleanTranscriptText(transcribeResult.output.text);
          console.log('📝 [TranscriptionManager] Cleaned cloud transcript:', cleanedTranscript);

          // If cleaning removed all content, use a placeholder
          const finalTranscript = cleanedTranscript.trim() || '[No speech detected]';
          console.log('📝 [TranscriptionManager] Final cloud transcript:', finalTranscript);

          return {
            success: true,
            transcript: finalTranscript
          };
        } else if (transcribeResult.predictionId) {
          // Async mode or still processing - return prediction ID for polling
          this.progressCallback?.({
            progress: 0.7,
            status: 'transcribing',
            message: 'Transcription started. Check status for updates.'
          });

          return {
            success: true,
            jobId: transcribeResult.predictionId, // Use predictionId as jobId for compatibility
            tempFilePath: tempFilePath
          };
        }
      }

      throw new Error('No prediction ID or transcript received from convert-and-transcribe');
    } catch (error) {
      console.error('❌ Cloud transcription error:', error);
      
      // Clean up temporary file on error
      if (tempFilePath) {
        console.log('🧹 Cleaning up temporary file after transcription error');
        await storageService.cleanupTemporaryAudio(tempFilePath);
      }
      
      this.progressCallback?.({
        progress: 0,
        status: 'failed',
        message: 'Cloud transcription failed'
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Cloud transcription failed'
      };
    }
  }

  /**
   * Check status of cloud transcription prediction (for async mode)
   * Note: Since we're using sync mode, this is primarily for compatibility
   */
  async checkCloudStatus(predictionId: string, tempFilePath?: string): Promise<TranscriptionResult> {
    try {
      console.warn('⚠️ checkCloudStatus called but convert-and-transcribe uses sync mode by default');
      console.log('🔄 Checking prediction status for predictionId:', predictionId);
      
      // Since we deprecated the old transcribeStatus endpoint and the new endpoint 
      // works in sync mode, we don't have a direct way to check status.
      // This method is mainly for backward compatibility.
      
      // For now, return a generic "still processing" response
      // In practice, the sync mode should return results immediately
      return {
        success: true,
        jobId: predictionId,
        tempFilePath: tempFilePath
      };
    } catch (error) {
      // Clean up temporary file on error
      if (tempFilePath) {
        console.log('🧹 Status check error, cleaning up temporary audio file');
        await storageService.cleanupTemporaryAudio(tempFilePath);
      }
      
      return {
        success: false,
        error: 'Failed to check transcription status'
      };
    }
  }

  /**
   * Complete transcription cleanup (for manual cleanup if needed)
   */
  async cleanupTranscription(tempFilePath: string): Promise<void> {
    if (tempFilePath && tempFilePath.includes('/temp-transcription/')) {
      console.log('🧹 Manual cleanup of temporary transcription file');
      await storageService.cleanupTemporaryAudio(tempFilePath);
    }
  }

  /**
   * Cancel ongoing transcription
   */
  cancelTranscription() {
    this.abortController?.abort();
    whisperService.clearCallbacks();
    this.progressCallback?.({
      progress: 0,
      status: 'failed',
      message: 'Transcription cancelled'
    });
  }
}

export const transcriptionManager = new TranscriptionManager();