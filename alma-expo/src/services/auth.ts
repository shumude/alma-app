import { supabase } from '../config/supabase';
import { User } from '@supabase/supabase-js';

export interface AuthState {
  user: User | null;
  isLoading: boolean;
  isAuthenticated: boolean;
  error: string | null;
}

export class AuthService {
  private listeners: Array<(state: AuthState) => void> = [];
  private currentState: AuthState = {
    user: null,
    isLoading: true,
    isAuthenticated: false,
    error: null,
  };

  constructor() {
    this.initializeAuth();
  }

  /**
   * Initialize auth and setup listener
   */
  private initializeAuth(): void {
    // Set a timeout to prevent infinite loading
    const timeout = setTimeout(() => {
      if (this.currentState.isLoading) {
        console.log('Auth initialization timeout - setting loading to false');
        this.currentState = {
          user: null,
          isLoading: false,
          isAuthenticated: false,
          error: null,
        };
        this.notifyListeners();
      }
    }, 3000); // 3 second timeout

    // Get initial session asynchronously first
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      clearTimeout(timeout);
      console.log('Initial session check:', session?.user?.email || 'No session', error);

      this.currentState = {
        user: session?.user || null,
        isLoading: false,
        isAuthenticated: !!session?.user,
        error: error?.message || null,
      };
      this.notifyListeners();
    }).catch((error) => {
      clearTimeout(timeout);
      console.error('Failed to get initial session:', error);
      this.currentState = {
        user: null,
        isLoading: false,
        isAuthenticated: false,
        error: null,
      };
      this.notifyListeners();
    });

    // Setup auth state change listener
    supabase.auth.onAuthStateChange((event, session) => {
      console.log('Auth state changed:', event, session?.user?.email);

      this.currentState = {
        user: session?.user || null,
        isLoading: false,
        isAuthenticated: !!session?.user,
        error: null,
      };

      this.notifyListeners();
    });
  }

  /**
   * Manual login
   */
  async login(email: string, password: string): Promise<{ success: boolean; error?: string }> {
    try {
      this.currentState = {
        ...this.currentState,
        isLoading: true,
        error: null,
      };
      this.notifyListeners();

      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        throw error;
      }

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Login failed';

      this.currentState = {
        ...this.currentState,
        isLoading: false,
        error: errorMessage,
      };
      this.notifyListeners();

      return { success: false, error: errorMessage };
    }
  }

  /**
   * Sign in with OTP (sends code to email)
   */
  async signInWithOtp(email: string): Promise<{ success: boolean; error?: string }> {
    try {
      this.currentState = {
        ...this.currentState,
        isLoading: true,
        error: null,
      };
      this.notifyListeners();

      const { data, error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          shouldCreateUser: true,
        },
      });

      if (error) {
        throw error;
      }

      this.currentState = {
        ...this.currentState,
        isLoading: false,
        error: null,
      };
      this.notifyListeners();

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to send OTP';

      this.currentState = {
        ...this.currentState,
        isLoading: false,
        error: errorMessage,
      };
      this.notifyListeners();

      return { success: false, error: errorMessage };
    }
  }

  /**
   * Verify OTP code
   */
  async verifyOtp(email: string, token: string): Promise<{ success: boolean; error?: string }> {
    try {
      this.currentState = {
        ...this.currentState,
        isLoading: true,
        error: null,
      };
      this.notifyListeners();

      const { data, error } = await supabase.auth.verifyOtp({
        email,
        token,
        type: 'email',
      });

      if (error) {
        throw error;
      }

      // Session will be automatically set by auth listener
      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Invalid or expired code';

      this.currentState = {
        ...this.currentState,
        isLoading: false,
        error: errorMessage,
      };
      this.notifyListeners();

      return { success: false, error: errorMessage };
    }
  }

  /**
   * Update user display name in auth
   */
  async updateDisplayName(displayName: string): Promise<{ success: boolean; error?: string }> {
    try {
      this.currentState = {
        ...this.currentState,
        isLoading: true,
        error: null,
      };
      this.notifyListeners();

      const { data, error } = await supabase.auth.updateUser({
        data: {
          display_name: displayName,
        },
      });

      if (error) {
        throw error;
      }

      // Update local state with new user data
      this.currentState = {
        ...this.currentState,
        user: data.user,
        isLoading: false,
        error: null,
      };
      this.notifyListeners();

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to update display name';

      this.currentState = {
        ...this.currentState,
        isLoading: false,
        error: errorMessage,
      };
      this.notifyListeners();

      return { success: false, error: errorMessage };
    }
  }

  /**
   * Logout
   */
  async logout(): Promise<void> {
    await supabase.auth.signOut();
  }

  /**
   * Delete the current user's account
   * This will delete all user data including sources, groups, podcasts, etc.
   */
  async deleteAccount(): Promise<{ success: boolean; error?: string }> {
    try {
      const user = this.getCurrentUser();
      if (!user) {
        return { success: false, error: 'No user is currently logged in' };
      }

      // Get the current session for authorization
      const { data: { session } } = await supabase.auth.getSession();
      if (!session) {
        return { success: false, error: 'No active session' };
      }

      // Call the edge function to delete the account
      const { data, error } = await supabase.functions.invoke('delete-account', {
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });

      if (error) {
        console.error('Account deletion error:', error);
        return { success: false, error: error.message || 'Failed to delete account' };
      }

      if (!data?.success) {
        return { success: false, error: data?.error || 'Failed to delete account' };
      }

      // Clear local storage
      try {
        const AsyncStorage = require('@react-native-async-storage/async-storage').default;
        await AsyncStorage.clear();
      } catch (storageError) {
        console.warn('Failed to clear local storage:', storageError);
      }

      // Sign out (this will trigger auth state listeners)
      await supabase.auth.signOut();

      return { success: true };
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : 'Failed to delete account';
      console.error('Delete account error:', error);
      return { success: false, error: errorMessage };
    }
  }

  /**
   * Get current auth state
   */
  getState(): AuthState {
    return { ...this.currentState };
  }

  /**
   * Get current user
   */
  getCurrentUser(): User | null {
    return this.currentState.user;
  }

  /**
   * Get current user ID
   */
  getCurrentUserId(): string | null {
    return this.currentState.user?.id || null;
  }

  /**
   * Check if user is authenticated
   */
  isAuthenticated(): boolean {
    return this.currentState.isAuthenticated;
  }

  /**
   * Check if auth is still loading
   */
  getIsLoading(): boolean {
    return this.currentState.isLoading;
  }

  /**
   * Add auth state listener
   */
  addListener(listener: (state: AuthState) => void): () => void {
    this.listeners.push(listener);
    
    // Return unsubscribe function
    return () => {
      const index = this.listeners.indexOf(listener);
      if (index > -1) {
        this.listeners.splice(index, 1);
      }
    };
  }

  /**
   * Notify all listeners of state changes
   */
  private notifyListeners(): void {
    this.listeners.forEach(listener => listener(this.currentState));
  }

  /**
   * Refresh the session
   */
  async refreshSession(): Promise<boolean> {
    try {
      const { data, error } = await supabase.auth.refreshSession();
      if (error) {
        console.error('Session refresh failed:', error);
        return false;
      }
      return !!data.session;
    } catch (error) {
      console.error('Session refresh error:', error);
      return false;
    }
  }

  /**
   * Clear user-specific data from local storage if switching users
   */
  async clearUserDataIfDifferentUser(newUserId: string): Promise<void> {
    try {
      // Clear AsyncStorage of user-specific data
      const AsyncStorage = require('@react-native-async-storage/async-storage').default;

      // Get the last logged-in user ID
      const lastUserId = await AsyncStorage.getItem('alma_last_user_id');

      // Only clear if this is a different user
      if (lastUserId && lastUserId !== newUserId) {
        console.log(`Different user detected: ${lastUserId} -> ${newUserId}. Clearing old data.`);

        // Keys to clear - user-specific cached data
        const keysToDelete = [
          'alma_sources',
          'alma_groups',
          'alma_sync_queue',
          'alma_local_sources',
          'alma_usage_tracking',
          'alma_credits',
        ];

        await AsyncStorage.multiRemove(keysToDelete);
        console.log('Old user data cleared from local storage');
      }

      // Update the last user ID
      await AsyncStorage.setItem('alma_last_user_id', newUserId);
    } catch (error) {
      console.error('Error clearing user data:', error);
      // Don't throw - this shouldn't block login
    }
  }
}

// Global instance
export const authService = new AuthService();