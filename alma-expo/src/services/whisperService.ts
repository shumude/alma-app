import { NativeModules, Platform, NativeEventEmitter } from 'react-native';
import { Paths, Directory, File } from 'expo-file-system';
import { transcriptionSettings, WhisperModelSize } from './transcriptionSettings';
import { modelDownloadManager } from './modelDownloadManager';

const isIOS = Platform.OS === 'ios';

// Get native module
const { WhisperModule } = NativeModules;

// Create event emitter for transcription progress
let whisperEventEmitter: NativeEventEmitter | null = null;
if (WhisperModule && isIOS) {
  whisperEventEmitter = new NativeEventEmitter(WhisperModule);
}

if (!WhisperModule && isIOS) {
  console.error('WhisperModule native module not found! Make sure the native plugin is properly linked.');
}

export interface WhisperTranscriptionProgress {
  progress: number;
  status: 'initializing' | 'loading_model' | 'transcribing' | 'complete' | 'failed';
  message: string;
}

export interface WhisperTranscriptionResult {
  success: boolean;
  transcript?: string;
  error?: string;
}

export interface ModelDownloadProgress {
  progress: number;
  status: 'downloading' | 'complete' | 'failed';
  message: string;
}

// Model metadata - maps model sizes to their download URLs from your HuggingFace repo
const modelMetadata: Record<WhisperModelSize, { filename: string; url: string; size: number }> = {
  'openai_whisper-tiny.en': {
    filename: 'openai_whisper-tiny.en',
    url: 'https://huggingface.co/Alma-hf/whisperkit-coreml-ios/tree/main/openai_whisper-tiny.en',
    size: 39 * 1024 * 1024,
  },
  'openai_whisper-base.en': {
    filename: 'openai_whisper-base.en',
    url: 'https://huggingface.co/Alma-hf/whisperkit-coreml-ios/tree/main/openai_whisper-base.en',
    size: 74 * 1024 * 1024,
  },
  'openai_whisper-small': {
    filename: 'openai_whisper-small',
    url: 'https://huggingface.co/Alma-hf/whisperkit-coreml-ios/tree/main/openai_whisper-small',
    size: 244 * 1024 * 1024,
  },
  'openai_whisper-small.en': {
    filename: 'openai_whisper-small.en',
    url: 'https://huggingface.co/Alma-hf/whisperkit-coreml-ios/tree/main/openai_whisper-small.en',
    size: 244 * 1024 * 1024,
  },
  'openai_whisper-large-v3-v20240930_547MB': {
    filename: 'openai_whisper-large-v3-v20240930_547MB',
    url: 'https://huggingface.co/Alma-hf/whisperkit-coreml-ios/tree/main/openai_whisper-large-v3-v20240930_547MB',
    size: 547 * 1024 * 1024,
  },
};

class WhisperService {
  private progressCallback?: (progress: WhisperTranscriptionProgress) => void;
  private modelDownloadCallback?: (progress: ModelDownloadProgress) => void;
  private modelsDir: Directory | null = null;
  private currentLoadedModel: WhisperModelSize | null = null;
  private cleanupTimeout: NodeJS.Timeout | null = null;
  private readonly CLEANUP_DELAY_MS = 5 * 60 * 1000; // 5 minutes
  private transcriptionProgressSubscription: any = null;

  constructor() {
    this.initModelsDir();
  }

  private async initModelsDir() {
    try {
      this.modelsDir = new Directory(Paths.document, 'whisper-models');

      // Create models directory if it doesn't exist
      if (!this.modelsDir.exists) {
        await this.modelsDir.create();
      }
    } catch (error) {
      console.error('❌ [WhisperService] Failed to initialize models directory:', error);
    }
  }

  /**
   * Set progress callback for transcription updates
   */
  setProgressCallback(callback: (progress: WhisperTranscriptionProgress) => void) {
    this.progressCallback = callback;
  }

  /**
   * Set progress callback for model download updates
   */
  setModelDownloadCallback(callback: (progress: ModelDownloadProgress) => void) {
    this.modelDownloadCallback = callback;
  }

  /**
   * Clear progress callbacks
   */
  clearCallbacks() {
    this.progressCallback = undefined;
    this.modelDownloadCallback = undefined;
  }

  /**
   * Check if model is downloaded locally
   */
  async isModelDownloaded(size: WhisperModelSize): Promise<boolean> {
    return modelDownloadManager.isModelDownloaded(size);
  }

  /**
   * Download model from HuggingFace using modelDownloadManager
   */
  async downloadModel(size: WhisperModelSize): Promise<boolean> {
    if (!isIOS) {
      console.error('WhisperKit is only available on iOS');
      return false;
    }

    if (!WhisperModule) {
      console.error('WhisperModule native module not available');
      return false;
    }

    try {
      // Check if already downloaded
      const isDownloaded = await modelDownloadManager.isModelDownloaded(size);
      if (isDownloaded) {
        this.modelDownloadCallback?.({
          progress: 1.0,
          status: 'complete',
          message: 'Model already downloaded',
        });
        // Still update settings
        await transcriptionSettings.setModelDownloaded(true);
        await transcriptionSettings.setWhisperModelSize(size);
        return true;
      }

      // Use modelDownloadManager to handle the actual download
      const success = await modelDownloadManager.downloadModel(size, (progress) => {
        // Convert manager progress to WhisperService progress format
        this.modelDownloadCallback?.({
          progress: progress.progress,
          status: progress.status === 'downloading' ? 'downloading' : 'complete',
          message: progress.message,
        });
      });

      if (!success) {
        throw new Error('Model download failed');
      }

      // Update settings after successful download
      await transcriptionSettings.setModelDownloaded(true);
      await transcriptionSettings.setWhisperModelSize(size);

      this.modelDownloadCallback?.({
        progress: 1.0,
        status: 'complete',
        message: 'Ready',
      });

      return true;
    } catch (error) {
      console.error('❌ [WhisperService] Download failed:', error);
      this.modelDownloadCallback?.({
        progress: 0.0,
        status: 'failed',
        message: `Download failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      });
      return false;
    }
  }

  /**
   * Delete model
   */
  async deleteModel(size: WhisperModelSize): Promise<boolean> {
    try {
      const success = await modelDownloadManager.deleteModel(size);
      if (success) {
        await transcriptionSettings.setModelDownloaded(false);
      }
      return success;
    } catch (error) {
      console.error('❌ [WhisperService] Delete failed:', error);
      return false;
    }
  }

  /**
   * Load model into WhisperKit (native)
   */
  private async loadModelToNative(size: WhisperModelSize): Promise<boolean> {
    if (!WhisperModule) {
      console.error('❌ WhisperModule not available');
      return false;
    }

    try {
      // Clear any existing cleanup timeout when loading a new model
      if (this.cleanupTimeout) {
        clearTimeout(this.cleanupTimeout);
        this.cleanupTimeout = null;
      }

      const modelPath = modelDownloadManager.getModelPath(size);
      console.log('🎙️ [WhisperService] Loading model from path:', modelPath);

      const result = await WhisperModule.loadModel(modelPath);
      console.log('🎙️ [WhisperService] Load model result:', JSON.stringify(result, null, 2));

      if (result.success) {
        console.log('🎙️ [WhisperService] Model loaded successfully, setting currentLoadedModel to:', size);
        this.currentLoadedModel = size;
        return true;
      } else {
        throw new Error(result.message || 'Failed to load model');
      }
    } catch (error) {
      console.error('❌ [WhisperService] Native load failed:', error);
      console.error('❌ [WhisperService] Error details:', JSON.stringify(error, Object.getOwnPropertyNames(error)));
      return false;
    }
  }

  /**
   * Start cleanup timer for auto-unload after 5 minutes of inactivity
   */
  private startCleanupTimer() {
    // Clear any existing timeout first
    if (this.cleanupTimeout) {
      clearTimeout(this.cleanupTimeout);
    }

    this.cleanupTimeout = setTimeout(() => {
      console.log('⏰ [WhisperService] 5-minute inactivity timeout reached, unloading model...');
      this.cleanup();
    }, this.CLEANUP_DELAY_MS);
  }

  /**
   * Initialize WhisperKit
   */
  async initializeWhisper(): Promise<boolean> {
    if (!isIOS) {
      console.error('WhisperKit is only available on iOS');
      return false;
    }

    try {
      const settings = await transcriptionSettings.loadSettings();
      const modelSize = settings.whisperModelSize || 'openai_whisper-small.en';

      console.log('🎙️ [WhisperService] Initializing with model:', modelSize);
      console.log('🎙️ [WhisperService] Settings:', JSON.stringify(settings, null, 2));

      this.progressCallback?.({
        progress: 0.0,
        status: 'initializing',
        message: 'Initializing transcription...',
      });

      // Check if model is downloaded, download if needed
      const isDownloaded = await this.isModelDownloaded(modelSize);
      console.log('🎙️ [WhisperService] Model downloaded:', isDownloaded);
      if (!isDownloaded) {
        this.progressCallback?.({
          progress: 0.0,
          status: 'loading_model',
          message: 'Preparing...',
        });

        // Set up callback to forward download progress to transcription progress
        const originalCallback = this.modelDownloadCallback;
        this.setModelDownloadCallback((progress) => {
          this.progressCallback?.({
            progress: progress.progress * 0.6, // Use 0-60% of progress bar for download
            status: 'loading_model',
            message: progress.message,
          });
          originalCallback?.(progress);
        });

        const downloadSuccess = await this.downloadModel(modelSize);

        // Restore original callback
        this.modelDownloadCallback = originalCallback;

        if (!downloadSuccess) {
          throw new Error('Failed to download model');
        }
      }

      // Load model to native
      console.log('🎙️ [WhisperService] Loading model to native...');
      let loaded;
      try {
        loaded = await this.loadModelToNative(modelSize);
      } catch (nativeError: any) {
        console.error('❌ [WhisperService] Native model loading error:', nativeError);
        throw new Error(`WhisperKit model loading failed: ${nativeError.message || 'Unknown native error'}`);
      }
      
      console.log('🎙️ [WhisperService] Model loaded to native:', loaded);
      if (!loaded) {
        throw new Error('Failed to load model to WhisperKit');
      }

      console.log('🎙️ [WhisperService] ✅ Initialization complete');
      return true;
    } catch (error) {
      console.error('❌ [WhisperService] Initialization failed:', error);
      this.progressCallback?.({
        progress: 0.0,
        status: 'failed',
        message: 'Initialization failed',
      });
      return false;
    }
  }

  /**
   * Transcribe audio file
   */
  async transcribe(audioPath: string): Promise<WhisperTranscriptionResult> {
    if (!isIOS) {
      return {
        success: false,
        error: 'WhisperKit is only available on iOS',
      };
    }

    if (!WhisperModule) {
      return {
        success: false,
        error: 'WhisperModule not available',
      };
    }

    try {
      // Clear any existing cleanup timeout when transcription starts
      if (this.cleanupTimeout) {
        clearTimeout(this.cleanupTimeout);
        this.cleanupTimeout = null;
      }

      console.log('🎙️ [WhisperService] Current loaded model:', this.currentLoadedModel);

      // Initialize if needed
      if (this.currentLoadedModel === null) {
        console.log('🎙️ [WhisperService] Model not loaded, initializing...');
        const initialized = await this.initializeWhisper();
        console.log('🎙️ [WhisperService] Initialization result:', initialized);
        if (!initialized) {
          return {
            success: false,
            error: 'Failed to initialize WhisperKit',
          };
        }
      } else {
        console.log('🎙️ [WhisperService] Model already loaded, skipping initialization');
      }

      this.progressCallback?.({
        progress: 0.0,
        status: 'initializing',
        message: 'Preparing for transcription...',
      });

      // Check if audio file exists
      let filePath = audioPath;
      if (audioPath.startsWith('file://')) {
        filePath = audioPath.replace('file://', '');
      } else if (audioPath.startsWith('local://')) {
        filePath = audioPath.replace('local://', '');
      }

      const audioFile = new File(filePath);
      if (!audioFile.exists) {
        throw new Error(`Audio file not found: ${filePath}`);
      }

      // Set up event listener for real-time progress updates
      if (whisperEventEmitter) {
        // Clean up any existing subscription
        if (this.transcriptionProgressSubscription) {
          this.transcriptionProgressSubscription.remove();
        }

        // Subscribe to progress events
        this.transcriptionProgressSubscription = whisperEventEmitter.addListener(
          'onTranscriptionProgress',
          (event: { progress: number; message: string }) => {
            this.progressCallback?.({
              progress: event.progress,
              status: 'transcribing',
              message: event.message,
            });
          }
        );
      }

      // Call native transcribe
      console.log('🎙️ [WhisperService] Calling native transcribe with path:', filePath);
      
      let result;
      try {
        result = await WhisperModule.transcribe(filePath);
      } catch (nativeError: any) {
        console.error('🎙️ [WhisperService] Native module error:', nativeError);
        throw new Error(`WhisperKit native error: ${nativeError.message || 'Unknown native error'}`);
      }
      
      console.log('🎙️ [WhisperService] Native transcribe result:', JSON.stringify(result, null, 2));

      if (result.success && result.text) {
        // Clean up event listener
        if (this.transcriptionProgressSubscription) {
          this.transcriptionProgressSubscription.remove();
          this.transcriptionProgressSubscription = null;
        }

        this.progressCallback?.({
          progress: 1.0,
          status: 'complete',
          message: 'Transcription complete',
        });

        // Start cleanup timer after successful transcription
        this.startCleanupTimer();

        return {
          success: true,
          transcript: result.text,
        };
      } else {
        throw new Error(result.error || 'Transcription failed');
      }
    } catch (error) {
      // Clean up event listener on error
      if (this.transcriptionProgressSubscription) {
        this.transcriptionProgressSubscription.remove();
        this.transcriptionProgressSubscription = null;
      }

      console.error('❌ [WhisperService] Transcription failed:', error);
      console.error('❌ [WhisperService] Error details:', JSON.stringify(error, Object.getOwnPropertyNames(error)));
      console.error('❌ [WhisperService] Error type:', typeof error);
      console.error('❌ [WhisperService] Error constructor:', error?.constructor?.name);

      // Extract more detailed error information
      let errorMessage = 'Transcription failed';
      if (error instanceof Error) {
        errorMessage = error.message;
      } else if (typeof error === 'object' && error !== null) {
        // Try to extract error details from React Native bridge error
        const err = error as any;
        if (err.code) errorMessage = `${err.code}: ${err.message || errorMessage}`;
        else if (err.message) errorMessage = err.message;
        else errorMessage = JSON.stringify(error);
      } else if (typeof error === 'string') {
        errorMessage = error;
      }

      console.error('❌ [WhisperService] Final error message:', errorMessage);

      this.progressCallback?.({
        progress: 0.0,
        status: 'failed',
        message: 'Transcription failed',
      });

      return {
        success: false,
        error: errorMessage,
      };
    }
  }

  /**
   * Clean up resources
   */
  async cleanup() {
    try {
      // Clear cleanup timer if it exists
      if (this.cleanupTimeout) {
        clearTimeout(this.cleanupTimeout);
        this.cleanupTimeout = null;
      }

      // Clean up event listener if it exists
      if (this.transcriptionProgressSubscription) {
        this.transcriptionProgressSubscription.remove();
        this.transcriptionProgressSubscription = null;
      }

      if (WhisperModule) {
        await WhisperModule.releaseModel();
        this.currentLoadedModel = null;
        console.log('🧹 [WhisperService] Released model resources');
      }
    } catch (error) {
      console.error('❌ [WhisperService] Cleanup error:', error);
    }
  }

  /**
   * Get model size estimate
   */
  getModelSize(size: WhisperModelSize): number {
    return modelMetadata[size]?.size || 0;
  }

  /**
   * Get formatted model size string
   */
  getFormattedModelSize(size: WhisperModelSize): string {
    const sizeInMB = Math.round(this.getModelSize(size) / (1024 * 1024));
    return `${sizeInMB} MB`;
  }
}

export const whisperService = new WhisperService();
