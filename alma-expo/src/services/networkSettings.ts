import AsyncStorage from '@react-native-async-storage/async-storage';

export type UploadPolicy = 'cellular-allowed' | 'wifi-only' | 'ask-me';

interface NetworkSettings {
  uploadPolicy: UploadPolicy;
  hasAskedUploadPolicy: boolean;
}

const NETWORK_SETTINGS_KEY = '@alma/network_settings';

class NetworkSettingsService {
  private settings: NetworkSettings = {
    uploadPolicy: 'ask-me', // Default: ask user on first large upload
    hasAskedUploadPolicy: false,
  };

  async loadSettings(): Promise<NetworkSettings> {
    try {
      const stored = await AsyncStorage.getItem(NETWORK_SETTINGS_KEY);
      if (stored) {
        this.settings = JSON.parse(stored);
      }
    } catch (error) {
      console.error('Failed to load network settings:', error);
    }
    return this.settings;
  }

  async saveSettings(settings: NetworkSettings): Promise<void> {
    try {
      this.settings = settings;
      await AsyncStorage.setItem(NETWORK_SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error('Failed to save network settings:', error);
      throw error;
    }
  }

  async setUploadPolicy(policy: UploadPolicy): Promise<void> {
    this.settings.uploadPolicy = policy;
    this.settings.hasAskedUploadPolicy = true;
    await this.saveSettings(this.settings);
  }

  async setHasAskedUploadPolicy(asked: boolean): Promise<void> {
    this.settings.hasAskedUploadPolicy = asked;
    await this.saveSettings(this.settings);
  }

  getUploadPolicy(): UploadPolicy {
    return this.settings.uploadPolicy;
  }

  hasAskedUploadPolicy(): boolean {
    return this.settings.hasAskedUploadPolicy;
  }
}

export const networkSettings = new NetworkSettingsService();
