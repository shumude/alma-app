import AsyncStorage from '@react-native-async-storage/async-storage';

export type TranscriptionMode = 'cloud' | 'local';
export type WhisperModelSize =
  | 'openai_whisper-tiny.en'
  | 'openai_whisper-base.en'
  | 'openai_whisper-small'
  | 'openai_whisper-small.en'
  | 'openai_whisper-large-v3-v20240930_547MB';
// Local transcription always uses WhisperKit on iOS

interface TranscriptionSettings {
  mode: TranscriptionMode;
  preferredLanguage?: string;
  whisperModelSize?: WhisperModelSize;
  isModelDownloaded?: boolean;
  modelDownloadProgress?: number;
}

const STORAGE_KEY = '@transcription_settings';

class TranscriptionSettingsService {
  private settings: TranscriptionSettings = {
    mode: 'local',
    preferredLanguage: 'en',
    whisperModelSize: 'openai_whisper-tiny.en',
    isModelDownloaded: false,
    modelDownloadProgress: 0,
  };

  /**
   * Load settings from AsyncStorage
   */
  async loadSettings(): Promise<TranscriptionSettings> {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (stored) {
        this.settings = { ...this.settings, ...JSON.parse(stored) };
      }
    } catch (error) {
      console.error('Failed to load transcription settings:', error);
    }
    return this.settings;
  }

  /**
   * Save settings to AsyncStorage
   */
  private async saveSettings(): Promise<void> {
    try {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.settings));
    } catch (error) {
      console.error('Failed to save transcription settings:', error);
    }
  }

  /**
   * Get current transcription mode
   */
  getMode(): TranscriptionMode {
    return this.settings.mode;
  }

  /**
   * Set transcription mode (cloud or local)
   */
  async setMode(mode: TranscriptionMode): Promise<void> {
    this.settings.mode = mode;
    await this.saveSettings();
  }

  /**
   * Get preferred language for transcription
   */
  getPreferredLanguage(): string | undefined {
    return this.settings.preferredLanguage;
  }

  /**
   * Set preferred language for transcription
   */
  async setPreferredLanguage(language: string | undefined): Promise<void> {
    this.settings.preferredLanguage = language;
    await this.saveSettings();
  }

  /**
   * Get all settings
   */
  getSettings(): TranscriptionSettings {
    return { ...this.settings };
  }

  /**
   * Update multiple settings at once
   */
  async updateSettings(updates: Partial<TranscriptionSettings>): Promise<void> {
    this.settings = { ...this.settings, ...updates };
    await this.saveSettings();
  }

  /**
   * Get current whisper model size
   */
  getWhisperModelSize(): WhisperModelSize {
    return this.settings.whisperModelSize || 'openai_whisper-tiny.en';
  }

  /**
   * Set whisper model size
   */
  async setWhisperModelSize(size: WhisperModelSize): Promise<void> {
    this.settings.whisperModelSize = size;
    // Reset download status when changing model
    this.settings.isModelDownloaded = false;
    this.settings.modelDownloadProgress = 0;
    await this.saveSettings();
  }

  /**
   * Check if model is downloaded
   */
  isModelDownloaded(): boolean {
    return this.settings.isModelDownloaded || false;
  }

  /**
   * Set model download status
   */
  async setModelDownloaded(downloaded: boolean): Promise<void> {
    this.settings.isModelDownloaded = downloaded;
    if (downloaded) {
      this.settings.modelDownloadProgress = 100;
    }
    await this.saveSettings();
  }

  /**
   * Get model download progress
   */
  getModelDownloadProgress(): number {
    return this.settings.modelDownloadProgress || 0;
  }

  /**
   * Set model download progress
   */
  async setModelDownloadProgress(progress: number): Promise<void> {
    this.settings.modelDownloadProgress = progress;
    await this.saveSettings();
  }


  /**
   * Reset to default settings
   */
  async resetToDefaults(): Promise<void> {
    this.settings = {
      mode: 'local',
      preferredLanguage: 'en',
      whisperModelSize: 'openai_whisper-tiny.en',
      isModelDownloaded: false,
      modelDownloadProgress: 0,
    };
    await this.saveSettings();
  }
}

// Export singleton instance
export const transcriptionSettings = new TranscriptionSettingsService();