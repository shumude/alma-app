import AsyncStorage from '@react-native-async-storage/async-storage';

const ONBOARDING_KEY = '@alma_onboarding_completed';
const FIRST_SOURCE_KEY = '@alma_first_source_created';
const FOCUS_GUIDE_KEY = '@alma_focus_guide_completed';

export const onboardingService = {
  // Check if user has completed the initial guide
  async hasCompletedGuide(): Promise<boolean> {
    try {
      const value = await AsyncStorage.getItem(ONBOARDING_KEY);
      return value === 'true';
    } catch (error) {
      console.error('Error checking onboarding status:', error);
      return false;
    }
  },

  // Mark the guide as completed
  async markGuideCompleted(): Promise<void> {
    try {
      await AsyncStorage.setItem(ONBOARDING_KEY, 'true');
    } catch (error) {
      console.error('Error marking guide completed:', error);
    }
  },

  // Check if user has created their first source
  async hasCreatedFirstSource(): Promise<boolean> {
    try {
      const value = await AsyncStorage.getItem(FIRST_SOURCE_KEY);
      return value === 'true';
    } catch (error) {
      console.error('Error checking first source status:', error);
      return false;
    }
  },

  // Mark that user has created their first source
  async markFirstSourceCreated(): Promise<void> {
    try {
      await AsyncStorage.setItem(FIRST_SOURCE_KEY, 'true');
    } catch (error) {
      console.error('Error marking first source created:', error);
    }
  },

  // Check if user has completed the focus guide
  async hasCompletedFocusGuide(): Promise<boolean> {
    try {
      const value = await AsyncStorage.getItem(FOCUS_GUIDE_KEY);
      return value === 'true';
    } catch (error) {
      console.error('Error checking focus guide status:', error);
      return false;
    }
  },

  // Mark the focus guide as completed
  async markFocusGuideCompleted(): Promise<void> {
    try {
      await AsyncStorage.setItem(FOCUS_GUIDE_KEY, 'true');
    } catch (error) {
      console.error('Error marking focus guide completed:', error);
    }
  },

  // Reset onboarding (useful for testing)
  async resetOnboarding(): Promise<void> {
    try {
      await AsyncStorage.multiRemove([ONBOARDING_KEY, FIRST_SOURCE_KEY, FOCUS_GUIDE_KEY]);
    } catch (error) {
      console.error('Error resetting onboarding:', error);
    }
  },
};
