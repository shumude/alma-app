import AsyncStorage from '@react-native-async-storage/async-storage';

export type TTSMode = 'cloud' | 'local';
export type TTSVoice = 'af_heart' | 'af_heart+am_michael' | string; // string for iOS voice IDs

interface TTSSettings {
  mode: TTSMode;
  voice: TTSVoice;
  speed: number;
}

// iOS Voice quality levels
export enum VoiceQuality {
  DEFAULT = 1,
  ENHANCED = 2,
  PREMIUM = 3,
}

// iOS Voice interface from native module
export interface IOSVoice {
  id: string;
  name: string;
  language: string;
  quality: VoiceQuality;
  qualityName: 'default' | 'enhanced' | 'premium';
}

// Hardcoded list of known premium and enhanced voices
export const KNOWN_HIGH_QUALITY_VOICES: IOSVoice[] = [
  // Premium voices (quality 3)
  {
    id: 'com.apple.voice.premium.en-US.Zoe',
    name: 'Zoe',
    language: 'en-US',
    quality: VoiceQuality.PREMIUM,
    qualityName: 'premium',
  },
  {
    id: 'com.apple.voice.premium.en-US.Ava',
    name: 'Ava',
    language: 'en-US',
    quality: VoiceQuality.PREMIUM,
    qualityName: 'premium',
  },
  // Enhanced voices (quality 2)
  {
    id: 'com.apple.voice.enhanced.en-US.Allison',
    name: 'Allison',
    language: 'en-US',
    quality: VoiceQuality.ENHANCED,
    qualityName: 'enhanced',
  },
  {
    id: 'com.apple.voice.enhanced.en-US.Evan',
    name: 'Evan',
    language: 'en-US',
    quality: VoiceQuality.ENHANCED,
    qualityName: 'enhanced',
  },
  {
    id: 'com.apple.voice.enhanced.en-US.Joelle',
    name: 'Joelle',
    language: 'en-US',
    quality: VoiceQuality.ENHANCED,
    qualityName: 'enhanced',
  },
  {
    id: 'com.apple.voice.enhanced.en-US.Nathan',
    name: 'Nathan',
    language: 'en-US',
    quality: VoiceQuality.ENHANCED,
    qualityName: 'enhanced',
  },
];

const STORAGE_KEY = '@tts_settings';

class TTSSettingsService {
  private settings: TTSSettings = {
    mode: 'local', // Default to local for reliability
    voice: 'samantha_fallback', // Default to Samantha for local mode
    speed: 1.0,
  };

  /**
   * Load settings from AsyncStorage
   */
  async loadSettings(): Promise<TTSSettings> {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_KEY);
      if (stored) {
        this.settings = { ...this.settings, ...JSON.parse(stored) };
      }
    } catch (error) {
      console.error('Failed to load TTS settings:', error);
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
      console.error('Failed to save TTS settings:', error);
    }
  }

  /**
   * Get current TTS mode
   */
  getMode(): TTSMode {
    return this.settings.mode;
  }

  /**
   * Set TTS mode (cloud or local)
   */
  async setMode(mode: TTSMode): Promise<void> {
    this.settings.mode = mode;
    await this.saveSettings();
  }

  /**
   * Get current voice
   */
  getVoice(): TTSVoice {
    return this.settings.voice;
  }

  /**
   * Set voice ('af_heart' or 'af_heart+am_michael')
   */
  async setVoice(voice: TTSVoice): Promise<void> {
    this.settings.voice = voice;
    await this.saveSettings();
  }

  /**
   * Get current speech speed
   */
  getSpeed(): number {
    return this.settings.speed;
  }

  /**
   * Set speech speed (0.5-2.0)
   */
  async setSpeed(speed: number): Promise<void> {
    this.settings.speed = Math.max(0.5, Math.min(2.0, speed));
    await this.saveSettings();
  }

  /**
   * Get all settings
   */
  getSettings(): TTSSettings {
    return { ...this.settings };
  }

  /**
   * Update multiple settings at once
   */
  async updateSettings(updates: Partial<TTSSettings>): Promise<void> {
    this.settings = { ...this.settings, ...updates };
    await this.saveSettings();
  }

  /**
   * Get voice display name
   */
  getVoiceDisplayName(voice: TTSVoice): string {
    switch (voice) {
      // Cloud voices
      case 'af_heart': return 'Sophia (Cloud)';
      case 'af_heart+am_michael': return 'Alex (Cloud)';
      // iOS fallback voices (old format)
      case 'ios_samantha': return 'Samantha (Default)';
      case 'ios_alex': return 'Alex (Premium)';
      case 'ios_noa': return 'Noa (Premium)';
      case 'samantha_fallback': return 'Samantha (Default)';
      default: {
        // For new iOS voice format (com.apple.*)
        if (typeof voice === 'string' && voice.startsWith('com.apple.')) {
          // Extract voice name from identifier
          // Format: com.apple.voice.enhanced.en-US.Joelle -> Joelle
          // Format: com.apple.eloquence.en-US.Eddy -> Eddy
          const parts = voice.split('.');
          const name = parts[parts.length - 1];
          return name || voice;
        }
        return voice;
      }
    }
  }

  /**
   * Get iOS voice identifier
   * Returns the voice ID if it's an iOS voice, undefined otherwise
   */
  getIOSVoiceId(voice: TTSVoice): string | undefined {
    // Cloud voices don't have iOS voice IDs
    if (voice === 'af_heart' || voice === 'af_heart+am_michael') {
      return undefined;
    }

    // If it's already a com.apple.* identifier, return it as-is
    if (typeof voice === 'string' && voice.startsWith('com.apple.')) {
      return voice;
    }

    // Fallback for old hardcoded voice IDs (for compatibility)
    switch (voice) {
      case 'samantha_fallback':
      case 'ios_samantha': return 'com.apple.voice.super-compact.en-US.Samantha';
      case 'ios_alex': return 'com.apple.ttsbundle.siri_male_en-US_compact';
      case 'ios_noa': return 'com.apple.ttsbundle.siri_female_en-US_compact';
      default: return undefined;
    }
  }

  /**
   * Check if voice is iOS voice (local TTS)
   */
  isIOSVoice(voice: TTSVoice): boolean {
    return voice.startsWith('com.apple.') || voice.startsWith('ios_');
  }

  /**
   * Check if voice is cloud voice
   */
  isCloudVoice(voice: TTSVoice): boolean {
    return voice === 'af_heart' || voice === 'af_heart+am_michael';
  }

  /**
   * Convert UI voice id to Kokoro preset voices array
   */
  getVoicesArray(voice: TTSVoice): string[] {
    if (voice === 'af_heart+am_michael') return ['af_heart', 'am_michael'];
    return ['af_heart'];
  }

  /**
   * Reset to default settings
   */
  async resetToDefaults(): Promise<void> {
    this.settings = {
      mode: 'local',
      voice: 'af_heart',
      speed: 1.0,
    };
    await this.saveSettings();
  }

  /**
   * Get all known high-quality voices with download status
   * Combines hardcoded list with actual device availability
   */
  getAllHighQualityVoices(deviceVoices: IOSVoice[]): (IOSVoice & { isDownloaded: boolean })[] {
    const deviceVoiceIds = new Set(deviceVoices.map((v) => v.id));

    const result = KNOWN_HIGH_QUALITY_VOICES.map((voice) => ({
      ...voice,
      isDownloaded: deviceVoiceIds.has(voice.id),
    })).sort((a, b) => {
      // Sort by: downloaded first, then by quality (premium > enhanced), then by name
      if (a.isDownloaded !== b.isDownloaded) {
        return a.isDownloaded ? -1 : 1;
      }
      if (a.quality !== b.quality) {
        return b.quality - a.quality;
      }
      return a.name.localeCompare(b.name);
    });

    return result;
  }

  /**
   * Filter voices by quality level (premium/enhanced only)
   */
  filterHighQualityVoices(voices: IOSVoice[]): IOSVoice[] {
    return voices.filter(
      (voice) => voice.quality === VoiceQuality.PREMIUM || voice.quality === VoiceQuality.ENHANCED
    );
  }

  /**
   * Get the best available high-quality voice
   * Priority: Premium > Enhanced > Samantha (default)
   */
  getBestHighQualityVoice(voices: IOSVoice[]): IOSVoice | null {
    // First try to find a premium voice
    const premiumVoices = voices.filter(
      (v) => v.quality === VoiceQuality.PREMIUM && v.language === 'en-US'
    );
    if (premiumVoices.length > 0) {
      return premiumVoices[0];
    }

    // Then try enhanced voices
    const enhancedVoices = voices.filter(
      (v) => v.quality === VoiceQuality.ENHANCED && v.language === 'en-US'
    );
    if (enhancedVoices.length > 0) {
      return enhancedVoices[0];
    }

    // Fallback: find Samantha
    const samantha = voices.find((v) => v.name === 'Samantha');
    return samantha || null;
  }

  /**
   * Check if voice is high quality (premium or enhanced)
   */
  isHighQualityVoice(voice: IOSVoice): boolean {
    return voice.quality === VoiceQuality.PREMIUM || voice.quality === VoiceQuality.ENHANCED;
  }

  /**
   * Get voice quality label
   */
  getQualityLabel(quality: VoiceQuality): string {
    switch (quality) {
      case VoiceQuality.PREMIUM:
        return 'Premium';
      case VoiceQuality.ENHANCED:
        return 'Enhanced';
      case VoiceQuality.DEFAULT:
        return 'Default';
      default:
        return 'Unknown';
    }
  }
}

// Export singleton instance
export const ttsSettings = new TTSSettingsService();