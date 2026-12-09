import { NativeModules } from 'react-native';
import { File } from 'expo-file-system';

const { NormalizeToWav } = NativeModules;

export interface AudioConversionResult {
  success: boolean;
  convertedPath?: string;
  originalFormat?: string;
  error?: string;
}

export interface AudioFormatInfo {
  format: string;
  needsConversion: boolean;
}

/**
 * Audio conversion service using native iOS Swift module for optimal audio processing
 * Converts any iOS-supported audio format to 16kHz mono WAV for Whisper transcription
 */
class AudioConverterService {

  /**
   * Analyze audio file format to determine if conversion is needed
   */
  async analyzeAudioFormat(audioPath: string): Promise<AudioFormatInfo> {
    try {
      const audioFile = new File(audioPath);
      if (!audioFile.exists) {
        throw new Error('Audio file not found');
      }

      // Get file extension to determine format
      const extension = (audioPath || '').toLowerCase().split('.').pop() || '';
      
      // For better transcription quality, convert all imported audio to optimal format
      // Only skip conversion for files that are already recorded with the app's recorder
      const isRecordedAudio = (audioPath || '').includes('Recording-') || (audioPath || '').includes('recording');
      const needsConversion = !isRecordedAudio || extension !== 'wav';
      
      return {
        format: extension,
        needsConversion,
      };
    } catch (error) {
      console.error('Failed to analyze audio format:', error);
      return {
        format: 'unknown',
        needsConversion: true, // Assume conversion needed on error
      };
    }
  }

  /**
   * Convert audio file to optimal format for Whisper transcription using native iOS module
   * Uses AVFoundation to convert any iOS-supported format to 16kHz mono WAV
   */
  async convertAudioForWhisper(sourceAudioPath: string): Promise<AudioConversionResult> {
    try {
      console.log('🔄 [AudioConverter] Starting native audio conversion for Whisper optimization');
      console.log(`📁 [AudioConverter] Source: ${sourceAudioPath}`);

      // Check if native module is available
      if (!NormalizeToWav) {
        throw new Error('NormalizeToWav native module not available');
      }

      // Check if conversion is needed
      const formatInfo = await this.analyzeAudioFormat(sourceAudioPath);
      if (!formatInfo.needsConversion) {
        console.log('✅ [AudioConverter] Audio already in optimal format, skipping conversion');
        return {
          success: true,
          convertedPath: sourceAudioPath,
          originalFormat: formatInfo.format
        };
      }

      // Ensure the source file exists
      const sourceFile = new File(sourceAudioPath);
      if (!sourceFile.exists) {
        throw new Error('Source audio file not found');
      }

      const fileSize = sourceFile.size ?? 0;
      console.log(`🔍 [AudioConverter] Converting ${formatInfo.format} to 16kHz mono WAV`);
      console.log(`📊 [AudioConverter] Source file size: ${Math.round(fileSize / 1024)} KB`);

      // Call native iOS conversion module
      const convertedPath = await NormalizeToWav.normalize(sourceAudioPath);
      
      if (!convertedPath) {
        throw new Error('Native conversion returned empty path');
      }

      // Verify the converted file exists and has content
      const convertedFile = new File(convertedPath);
      const convertedSize = convertedFile.size ?? 0;
      if (!convertedFile.exists || convertedSize === 0) {
        throw new Error('Conversion failed - output file is empty or missing');
      }

      console.log(`✅ [AudioConverter] Native conversion completed successfully`);
      console.log(`📁 [AudioConverter] Output: ${convertedPath}`);
      console.log(`📊 [AudioConverter] Output size: ${Math.round(convertedSize / 1024)} KB`);

      return {
        success: true,
        convertedPath: `file://${convertedPath}`, // Add file:// prefix for consistency
        originalFormat: formatInfo.format
      };

    } catch (error) {
      console.error('❌ [AudioConverter] Native conversion failed:', error);
      
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Native audio conversion failed',
        originalFormat: 'unknown'
      };
    }
  }

  /**
   * Get the optimal filename for converted audio
   */
  getConvertedFilename(originalPath: string, contentId?: string): string {
    const timestamp = Date.now();
    const baseName = contentId ? contentId.split(':')[1]?.substring(0, 8) || timestamp : timestamp;
    return `whisper_${baseName}.wav`;
  }

  /**
   * Clean up temporary converted files
   */
  async cleanupConvertedFile(convertedPath: string): Promise<void> {
    try {
      // Remove file:// prefix if present
      const cleanPath = convertedPath.startsWith('file://')
        ? convertedPath.replace('file://', '')
        : convertedPath;

      const file = new File(cleanPath);
      if (file.exists) {
        await file.delete();
        console.log(`🗑️ [AudioConverter] Cleaned up converted file: ${cleanPath}`);
      }
    } catch (error) {
      console.warn('⚠️ [AudioConverter] Failed to cleanup converted file:', error);
    }
  }

  /**
   * Check if native conversion is available on this platform
   */
  isNativeConversionAvailable(): boolean {
    return !!NormalizeToWav && typeof NormalizeToWav.normalize === 'function';
  }
}

// Export singleton instance
export const audioConverter = new AudioConverterService();