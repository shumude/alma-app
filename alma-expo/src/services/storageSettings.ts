import AsyncStorage from '@react-native-async-storage/async-storage';

export type StorageMode = 'cloud' | 'local';

interface StorageSettings {
  mode: StorageMode;
  autoSync: boolean; // For future sync functionality when online
}

const STORAGE_SETTINGS_KEY = '@alma/storage_settings';

class StorageSettingsService {
  private settings: StorageSettings = {
    mode: 'cloud', // Default to cloud for backward compatibility
    autoSync: true,
  };

  async loadSettings(): Promise<StorageSettings> {
    try {
      const stored = await AsyncStorage.getItem(STORAGE_SETTINGS_KEY);
      if (stored) {
        this.settings = JSON.parse(stored);
      }
    } catch (error) {
      console.error('Failed to load storage settings:', error);
    }
    return this.settings;
  }

  async saveSettings(settings: StorageSettings): Promise<void> {
    try {
      this.settings = settings;
      await AsyncStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      console.error('Failed to save storage settings:', error);
      throw error;
    }
  }

  async setMode(mode: StorageMode): Promise<void> {
    this.settings.mode = mode;
    await this.saveSettings(this.settings);
  }

  async setAutoSync(enabled: boolean): Promise<void> {
    this.settings.autoSync = enabled;
    await this.saveSettings(this.settings);
  }

  getMode(): StorageMode {
    return this.settings.mode;
  }

  isLocalOnly(): boolean {
    return this.settings.mode === 'local';
  }

  isAutoSyncEnabled(): boolean {
    return this.settings.autoSync && this.settings.mode === 'cloud';
  }
}

export const storageSettings = new StorageSettingsService();