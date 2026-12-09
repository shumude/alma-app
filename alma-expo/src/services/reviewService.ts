import AsyncStorage from '@react-native-async-storage/async-storage';
import * as StoreReview from 'expo-store-review';
import { Platform } from 'react-native';

// Keys for AsyncStorage
const LAST_REVIEW_REQUEST_KEY = '@alma/last_review_request';
const APP_INSTALL_DATE_KEY = '@alma/app_install_date';
const APP_OPEN_COUNT_KEY = '@alma/app_open_count';

// Review request thresholds
// Note: Apple automatically limits prompts to 3 per year at the OS level
const MIN_DAYS_BETWEEN_REQUESTS = 120; // 4 months between our requests
const MIN_DAYS_SINCE_INSTALL = 7; // Wait at least a week
const MIN_APP_OPENS = 10; // User must be engaged

interface ReviewRequestState {
  lastRequestDate: string | null;
  installDate: string;
  appOpenCount: number;
}

class ReviewService {
  /**
   * Initialize the review service on first app launch
   */
  async initialize(): Promise<void> {
    try {
      const installDate = await AsyncStorage.getItem(APP_INSTALL_DATE_KEY);
      if (!installDate) {
        await AsyncStorage.setItem(APP_INSTALL_DATE_KEY, new Date().toISOString());
      }
    } catch (error) {
      console.error('Failed to initialize review service:', error);
    }
  }

  /**
   * Get the current review request state
   */
  private async getState(): Promise<ReviewRequestState> {
    try {
      const [lastRequestDate, installDate, appOpenCount] = await Promise.all([
        AsyncStorage.getItem(LAST_REVIEW_REQUEST_KEY),
        AsyncStorage.getItem(APP_INSTALL_DATE_KEY),
        AsyncStorage.getItem(APP_OPEN_COUNT_KEY),
      ]);

      return {
        lastRequestDate: lastRequestDate,
        installDate: installDate || new Date().toISOString(),
        appOpenCount: parseInt(appOpenCount || '0', 10),
      };
    } catch (error) {
      console.error('Failed to get review state:', error);
      return {
        lastRequestDate: null,
        installDate: new Date().toISOString(),
        appOpenCount: 0,
      };
    }
  }

  /**
   * Check if we should request a review based on current conditions
   */
  private async shouldRequestReview(): Promise<boolean> {
    try {
      // Check if the StoreReview API is available
      const isAvailable = await StoreReview.isAvailableAsync();
      if (!isAvailable) {
        console.log('[ReviewService] Store review not available on this platform');
        return false;
      }

      const state = await this.getState();

      // Check minimum app opens
      if (state.appOpenCount < MIN_APP_OPENS) {
        console.log(`[ReviewService] Not enough app opens (${state.appOpenCount}/${MIN_APP_OPENS})`);
        return false;
      }

      // Check days since install
      const daysSinceInstall = this.getDaysSince(new Date(state.installDate));
      if (daysSinceInstall < MIN_DAYS_SINCE_INSTALL) {
        console.log(`[ReviewService] Too soon since install (${daysSinceInstall}/${MIN_DAYS_SINCE_INSTALL} days)`);
        return false;
      }

      // Check time since last request
      if (state.lastRequestDate) {
        const daysSinceLastRequest = this.getDaysSince(new Date(state.lastRequestDate));
        if (daysSinceLastRequest < MIN_DAYS_BETWEEN_REQUESTS) {
          console.log(`[ReviewService] Too soon since last request (${daysSinceLastRequest}/${MIN_DAYS_BETWEEN_REQUESTS} days)`);
          return false;
        }
      }

      // Note: Apple automatically enforces a 3-per-year limit at the OS level
      return true;
    } catch (error) {
      console.error('Failed to check review eligibility:', error);
      return false;
    }
  }

  /**
   * Calculate days between a past date and now
   */
  private getDaysSince(date: Date): number {
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    return Math.floor(diffMs / (1000 * 60 * 60 * 24));
  }

  /**
   * Request a review from the user
   */
  private async requestReview(): Promise<void> {
    try {
      const shouldRequest = await this.shouldRequestReview();
      if (!shouldRequest) {
        return;
      }

      console.log('[ReviewService] Requesting app review...');

      // Request the review
      await StoreReview.requestReview();

      // Update state
      await AsyncStorage.setItem(LAST_REVIEW_REQUEST_KEY, new Date().toISOString());

      console.log('[ReviewService] Review requested successfully');
    } catch (error) {
      console.error('Failed to request review:', error);
    }
  }

  /**
   * Track app open and potentially request review
   * Call this when the app comes to foreground
   */
  async onAppOpen(): Promise<void> {
    try {
      const state = await this.getState();
      const newCount = state.appOpenCount + 1;
      
      // Update app open count
      await AsyncStorage.setItem(APP_OPEN_COUNT_KEY, newCount.toString());
      
      console.log(`[ReviewService] App opened ${newCount} times`);
      
      // Only attempt review request occasionally and when conditions are met
      // Check every 5th app open to avoid being too aggressive
      if (newCount % 5 === 0) {
        const shouldRequest = await this.shouldRequestReview();
        if (shouldRequest) {
          // Add small delay to let app settle
          setTimeout(() => {
            this.requestReview();
          }, 2000);
        }
      }
    } catch (error) {
      console.error('Failed to track app open:', error);
    }
  }

  /**
   * Reset review state (for testing purposes)
   */
  async resetState(): Promise<void> {
    try {
      await Promise.all([
        AsyncStorage.removeItem(LAST_REVIEW_REQUEST_KEY),
        AsyncStorage.removeItem(APP_OPEN_COUNT_KEY),
      ]);
      console.log('[ReviewService] State reset successfully');
    } catch (error) {
      console.error('Failed to reset review state:', error);
    }
  }
}

export const reviewService = new ReviewService();
