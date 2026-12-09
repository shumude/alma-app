import { Paths, Directory, File } from 'expo-file-system';
import { createDownloadResumable } from 'expo-file-system/legacy';
import { WhisperModelSize } from './transcriptionSettings';

export interface DownloadProgress {
  progress: number;
  status: 'downloading' | 'extracting' | 'complete' | 'failed';
  message: string;
  bytesDownloaded?: number;
  totalBytes?: number;
}

/**
 * Model file manifests - defines what files exist in each model on HuggingFace
 * This would need to be updated if the model structure changes
 */
const modelManifests: Record<WhisperModelSize, { files: string[]; description: string }> = {
  'openai_whisper-tiny.en': {
    description: 'Tiny English model (~39 MB)',
    files: [
      'config.json',
      'generation_config.json',
      'MelSpectrogram.mlmodelc/coremldata.bin',
      'MelSpectrogram.mlmodelc/metadata.json',
      'MelSpectrogram.mlmodelc/model.mil',
      'MelSpectrogram.mlmodelc/weights/weight.bin',
      'MelSpectrogram.mlmodelc/analytics/coremldata.bin',
      'AudioEncoder.mlmodelc/coremldata.bin',
      'AudioEncoder.mlmodelc/metadata.json',
      'AudioEncoder.mlmodelc/model.mil',
      'AudioEncoder.mlmodelc/model.mlmodel',
      'AudioEncoder.mlmodelc/weights/weight.bin',
      'AudioEncoder.mlmodelc/analytics/coremldata.bin',
      'TextDecoder.mlmodelc/coremldata.bin',
      'TextDecoder.mlmodelc/metadata.json',
      'TextDecoder.mlmodelc/model.mil',
      'TextDecoder.mlmodelc/model.mlmodel',
      'TextDecoder.mlmodelc/weights/weight.bin',
      'TextDecoder.mlmodelc/analytics/coremldata.bin',
    ],
  },
  'openai_whisper-base.en': {
    description: 'Base English model (~74 MB)',
    files: [
      'config.json',
      'generation_config.json',
      'MelSpectrogram.mlmodelc/coremldata.bin',
      'MelSpectrogram.mlmodelc/metadata.json',
      'MelSpectrogram.mlmodelc/model.mil',
      'MelSpectrogram.mlmodelc/weights/weight.bin',
      'MelSpectrogram.mlmodelc/analytics/coremldata.bin',
      'AudioEncoder.mlmodelc/coremldata.bin',
      'AudioEncoder.mlmodelc/metadata.json',
      'AudioEncoder.mlmodelc/model.mil',
      'AudioEncoder.mlmodelc/model.mlmodel',
      'AudioEncoder.mlmodelc/weights/weight.bin',
      'AudioEncoder.mlmodelc/analytics/coremldata.bin',
      'TextDecoder.mlmodelc/coremldata.bin',
      'TextDecoder.mlmodelc/metadata.json',
      'TextDecoder.mlmodelc/model.mil',
      'TextDecoder.mlmodelc/model.mlmodel',
      'TextDecoder.mlmodelc/weights/weight.bin',
      'TextDecoder.mlmodelc/analytics/coremldata.bin',
    ],
  },
  'openai_whisper-small': {
    description: 'Small Multilingual model (~244 MB)',
    files: [
      'config.json',
      'generation_config.json',
      'MelSpectrogram.mlmodelc/coremldata.bin',
      'MelSpectrogram.mlmodelc/metadata.json',
      'MelSpectrogram.mlmodelc/model.mil',
      'MelSpectrogram.mlmodelc/weights/weight.bin',
      'MelSpectrogram.mlmodelc/analytics/coremldata.bin',
      'AudioEncoder.mlmodelc/coremldata.bin',
      'AudioEncoder.mlmodelc/metadata.json',
      'AudioEncoder.mlmodelc/model.mil',
      'AudioEncoder.mlmodelc/model.mlmodel',
      'AudioEncoder.mlmodelc/weights/weight.bin',
      'AudioEncoder.mlmodelc/analytics/coremldata.bin',
      'TextDecoder.mlmodelc/coremldata.bin',
      'TextDecoder.mlmodelc/metadata.json',
      'TextDecoder.mlmodelc/model.mil',
      'TextDecoder.mlmodelc/model.mlmodel',
      'TextDecoder.mlmodelc/weights/weight.bin',
      'TextDecoder.mlmodelc/analytics/coremldata.bin',
    ],
  },
  'openai_whisper-small.en': {
    description: 'Small English model (~244 MB)',
    files: [
      'config.json',
      'generation_config.json',
      'MelSpectrogram.mlmodelc/coremldata.bin',
      'MelSpectrogram.mlmodelc/metadata.json',
      'MelSpectrogram.mlmodelc/model.mil',
      'MelSpectrogram.mlmodelc/weights/weight.bin',
      'MelSpectrogram.mlmodelc/analytics/coremldata.bin',
      'AudioEncoder.mlmodelc/coremldata.bin',
      'AudioEncoder.mlmodelc/metadata.json',
      'AudioEncoder.mlmodelc/model.mil',
      'AudioEncoder.mlmodelc/model.mlmodel',
      'AudioEncoder.mlmodelc/weights/weight.bin',
      'AudioEncoder.mlmodelc/analytics/coremldata.bin',
      'TextDecoder.mlmodelc/coremldata.bin',
      'TextDecoder.mlmodelc/metadata.json',
      'TextDecoder.mlmodelc/model.mil',
      'TextDecoder.mlmodelc/model.mlmodel',
      'TextDecoder.mlmodelc/weights/weight.bin',
      'TextDecoder.mlmodelc/analytics/coremldata.bin',
    ],
  },
  'openai_whisper-large-v3-v20240930_547MB': {
    description: 'Large v3 Multilingual model (~547 MB)',
    files: [
      'config.json',
      'generation_config.json',
      'MelSpectrogram.mlmodelc/coremldata.bin',
      'MelSpectrogram.mlmodelc/metadata.json',
      'MelSpectrogram.mlmodelc/model.mil',
      'MelSpectrogram.mlmodelc/weights/weight.bin',
      'MelSpectrogram.mlmodelc/analytics/coremldata.bin',
      'AudioEncoder.mlmodelc/coremldata.bin',
      'AudioEncoder.mlmodelc/metadata.json',
      'AudioEncoder.mlmodelc/model.mil',
      'AudioEncoder.mlmodelc/model.mlmodel',
      'AudioEncoder.mlmodelc/weights/weight.bin',
      'AudioEncoder.mlmodelc/analytics/coremldata.bin',
      'TextDecoder.mlmodelc/coremldata.bin',
      'TextDecoder.mlmodelc/metadata.json',
      'TextDecoder.mlmodelc/model.mil',
      'TextDecoder.mlmodelc/model.mlmodel',
      'TextDecoder.mlmodelc/weights/weight.bin',
      'TextDecoder.mlmodelc/analytics/coremldata.bin',
    ],
  },
};

class ModelDownloadManager {
  private modelsDir: Directory | null = null;

  constructor() {
    this.initModelsDir();
  }

  private async initModelsDir() {
    try {
      this.modelsDir = new Directory(Paths.document, 'whisper-models');

      if (!this.modelsDir.exists) {
        await this.modelsDir.create();
      }
    } catch (error) {
      console.error('❌ [ModelDownloadManager] Failed to initialize models directory:', error);
    }
  }

  /**
   * Get model directory path (returns plain path without file:// prefix for native module)
   */
  getModelPath(modelSize: WhisperModelSize): string {
    if (!this.modelsDir) {
      throw new Error('Models directory not initialized');
    }
    const modelFolderName = this.getModelFolderName(modelSize);
    // Strip file:// prefix if present (URI -> plain path)
    const basePath = this.modelsDir.uri.replace(/^file:\/\//, '');
    return `${basePath}${modelFolderName}`;
  }

  /**
   * Get model folder name
   */
  private getModelFolderName(modelSize: WhisperModelSize): string {
    return modelSize;
  }

  /**
   * Check if model is fully downloaded
   */
  async isModelDownloaded(modelSize: WhisperModelSize): Promise<boolean> {
    try {
      if (!this.modelsDir) {
        console.error('❌ [ModelDownloadManager] Models directory not initialized');
        return false;
      }

      const modelFolderName = this.getModelFolderName(modelSize);
      const dir = new Directory(this.modelsDir, modelFolderName);

      if (!dir.exists) {
        return false;
      }

      // Check if all required files exist
      const manifest = modelManifests[modelSize];
      if (!manifest) {
        return true; // Assume downloaded if no manifest (backward compat)
      }

      for (const fileName of manifest.files) {
        const file = new File(dir, fileName);
        if (!file.exists) {
          return false;
        }
      }

      return true;
    } catch (error) {
      console.error('❌ [ModelDownloadManager] Error checking model:', error);
      return false;
    }
  }

  /**
   * Download model from HuggingFace
   */
  async downloadModel(
    modelSize: WhisperModelSize,
    onProgress: (progress: DownloadProgress) => void
  ): Promise<boolean> {
    try {
      if (!this.modelsDir) {
        throw new Error('Models directory not initialized');
      }

      const manifest = modelManifests[modelSize];
      if (!manifest) {
        throw new Error(`Unknown model: ${modelSize}`);
      }

      const modelFolderName = this.getModelFolderName(modelSize);
      const modelDir = new Directory(this.modelsDir, modelFolderName);

      // Create model directory
      if (!modelDir.exists) {
        await modelDir.create();
      }

      // Download each file
      const files = manifest.files;
      for (let i = 0; i < files.length; i++) {
        const fileName = files[i];

        const fileUrl = this.buildHuggingFaceUrl(modelSize, fileName);
        // Strip file:// prefix for plain file path (needed for legacy download API)
        const basePath = modelDir.uri.replace(/^file:\/\//, '');
        const filePath = `${basePath}${fileName}`;

        // Create subdirectories if needed (e.g., weights/weight.bin)
        if (fileName.includes('/')) {
          const fileDir = fileName.substring(0, fileName.lastIndexOf('/'));
          const subDir = new Directory(modelDir, fileDir);
          if (!subDir.exists) {
            await subDir.create();
          }
        }

        // Download the file
        await this.downloadFile(fileUrl, filePath, (fileProgress) => {
          const totalProgress = (i + fileProgress) / files.length;
          const progressPercent = Math.round(totalProgress * 100);
          onProgress({
            progress: totalProgress,
            status: 'downloading',
            message: `Preparing... ${progressPercent}%`,
          });
        });
      }

      onProgress({
        progress: 1.0,
        status: 'complete',
        message: 'Ready',
      });

      return true;
    } catch (error) {
      console.error('❌ [ModelDownloadManager] Download failed:', error);
      onProgress({
        progress: 0,
        status: 'failed',
        message: `Download failed: ${error instanceof Error ? error.message : 'Unknown error'}`,
      });
      return false;
    }
  }

  /**
   * Build HuggingFace download URL
   */
  private buildHuggingFaceUrl(modelSize: WhisperModelSize, file: string): string {
    const baseUrl = 'https://huggingface.co/Alma-hf/whisperkit-coreml-ios/resolve/main';
    const modelFolder = this.getModelFolderName(modelSize);
    return `${baseUrl}/${modelFolder}/${file}`;
  }

  /**
   * Download a single file from URL to local path
   */
  private async downloadFile(
    url: string,
    filePath: string,
    onProgress?: (progress: number) => void
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      const downloadResumable = createDownloadResumable(
        url,
        filePath,
        {},
        (progress) => {
          const { totalBytesExpectedToWrite, totalBytesWritten } = progress;
          if (totalBytesExpectedToWrite && totalBytesExpectedToWrite > 0) {
            const progressPercent = totalBytesWritten / totalBytesExpectedToWrite;
            onProgress?.(progressPercent);
          }
        }
      );

      downloadResumable
        .downloadAsync()
        .then((result) => {
          if (result) {
            resolve();
          } else {
            reject(new Error('Download returned null'));
          }
        })
        .catch((error) => {
          console.error(`❌ [ModelDownloadManager] Download error: ${error}`);
          reject(error);
        });
    });
  }

  /**
   * Delete a downloaded model
   */
  async deleteModel(modelSize: WhisperModelSize): Promise<boolean> {
    try {
      if (!this.modelsDir) {
        return false;
      }

      const modelFolderName = this.getModelFolderName(modelSize);
      const dir = new Directory(this.modelsDir, modelFolderName);

      if (dir.exists) {
        await dir.delete();
      }

      return true;
    } catch (error) {
      console.error('❌ [ModelDownloadManager] Delete failed:', error);
      return false;
    }
  }

  /**
   * Get model manifest info
   */
  getModelInfo(modelSize: WhisperModelSize): { description: string; files: string[] } | null {
    return modelManifests[modelSize] || null;
  }

  /**
   * List all downloaded models
   */
  async listDownloadedModels(): Promise<WhisperModelSize[]> {
    try {
      const downloaded: WhisperModelSize[] = [];

      for (const modelSize of Object.keys(modelManifests) as WhisperModelSize[]) {
        const isDownloaded = await this.isModelDownloaded(modelSize);
        if (isDownloaded) {
          downloaded.push(modelSize);
        }
      }

      return downloaded;
    } catch (error) {
      console.error('❌ [ModelDownloadManager] Error listing models:', error);
      return [];
    }
  }
}

export const modelDownloadManager = new ModelDownloadManager();
