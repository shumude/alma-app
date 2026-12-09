import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../config/supabase';
import { UserUsageTracking, FeatureType, UsageCheckResult } from '../types/usage';

interface UsageTrackingContextType {
  usage: UserUsageTracking | null;
  loading: boolean;
  checkFeatureUsage: (feature: FeatureType) => UsageCheckResult;
  incrementUsage: (feature: FeatureType) => Promise<boolean>;
  recordAdImpression: () => Promise<void>;
  watchAd: (creditsToGrant?: number) => Promise<boolean>;
  refreshUsage: () => Promise<void>;
}

const UsageTrackingContext = createContext<UsageTrackingContextType | undefined>(undefined);

const FREE_TIER_LIMITS = {
  photoSourcesLimit: 10,
  podcastsLimit: 4,
  textAsksLimit: 100,
  photoAsksLimit: 20,
};

export const UsageTrackingProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [usage, setUsage] = useState<UserUsageTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  // Get current user and fetch usage
  useEffect(() => {
    const initializeUsage = async () => {
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (!user) {
          setLoading(false);
          return;
        }

        setUserId(user.id);
        await fetchUsageData(user.id);
      } catch (error) {
        console.error('Error initializing usage tracking:', error);
        setLoading(false);
      }
    };

    initializeUsage();
  }, []);

  const fetchUsageData = async (uid: string) => {
    try {
      setLoading(true);

      // Try to load from cache first
      const cached = await AsyncStorage.getItem(`usage_${uid}`);
      if (cached) {
        const cachedUsage = JSON.parse(cached);
        setUsage(cachedUsage);
      }

      // Get current period (month)
      const now = new Date();
      const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      // Try to fetch from Supabase (online)
      try {
        const { data, error } = await supabase
          .from('user_usage_public')
          .select('*')
          .eq('user_id', uid)
          .gte('period_start', periodStart.toISOString())
          .lte('period_end', periodEnd.toISOString())
          .single();

        if (error && error.code !== 'PGRST116') { // PGRST116 = no rows
          throw error;
        }

        let usageData: UserUsageTracking | null = null;

        if (!data) {
          // Create new usage record for this period using RPC
          const { data: newUsage, error: createError } = await supabase
            .rpc('get_or_create_usage_tracking', { p_user_id: uid });

          if (createError) throw createError;
          usageData = newUsage as UserUsageTracking;
        } else {
          usageData = data as UserUsageTracking;
        }

        // Sync pending offline increments to Supabase
        const pendingKey = `pending_usage_${uid}`;
        const pending = await AsyncStorage.getItem(pendingKey);
        if (pending && usageData) {
          const pendingIncrements = JSON.parse(pending);
          console.log('📡 Syncing pending usage increments:', pendingIncrements);

          // Call increment_usage RPC for each pending increment
          if (pendingIncrements.photo_sources > 0) {
            for (let i = 0; i < pendingIncrements.photo_sources; i++) {
              await supabase.rpc('increment_usage', {
                p_user_id: uid,
                p_feature: 'photo_sources_used'
              });
            }
          }

          if (pendingIncrements.podcasts > 0) {
            for (let i = 0; i < pendingIncrements.podcasts; i++) {
              await supabase.rpc('increment_usage', {
                p_user_id: uid,
                p_feature: 'podcasts_generated'
              });
            }
          }

          // Clear pending increments after successful sync
          await AsyncStorage.removeItem(pendingKey);
          console.log('📡 Pending usage synced successfully');

          // Refetch to get updated values
          const { data: updatedData } = await supabase
            .from('user_usage_public')
            .select('*')
            .eq('user_id', uid)
            .gte('period_start', periodStart.toISOString())
            .lte('period_end', periodEnd.toISOString())
            .single();

          if (updatedData) {
            usageData = updatedData as UserUsageTracking;
          }
        }

        // Cache the updated data
        await AsyncStorage.setItem(`usage_${uid}`, JSON.stringify(usageData));
        setUsage(usageData);
      } catch (error) {
        // Network error - use cached data if available
        console.log('📡 Offline: using cached usage data');
        if (!cached) {
          // No cache, use default free tier limits
          const defaultUsage: UserUsageTracking = {
            id: 'offline',
            user_id: uid,
            period_start: periodStart.toISOString(),
            period_end: periodEnd.toISOString(),
            tier: 'free',
            photo_sources_used: 0,
            photo_sources_limit: FREE_TIER_LIMITS.photoSourcesLimit,
            podcasts_generated: 0,
            podcasts_limit: FREE_TIER_LIMITS.podcastsLimit,
            credits_balance: 0,
            credits_limit: 100,
            credits_earned_from_ads: 0,
            created_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          };
          setUsage(defaultUsage);
        }
      }
    } catch (error) {
      console.error('Error fetching usage data:', error);
    } finally {
      setLoading(false);
    }
  };

  const refreshUsage = useCallback(async () => {
    if (userId) {
      await fetchUsageData(userId);
    }
  }, [userId]);

  const checkFeatureUsage = useCallback((feature: FeatureType): UsageCheckResult => {
    if (!usage) {
      return { allowed: false, remaining: 0, limit: 0, needsRefill: true };
    }

    let used = 0;
    let limit = 0;

    switch (feature) {
      case 'photo_source':
        used = usage.photo_sources_used;
        limit = usage.photo_sources_limit;
        break;
      case 'podcast':
        used = usage.podcasts_generated;
        limit = usage.podcasts_limit;
        break;
      case 'text_ask':
      case 'photo_ask':
      case 'youtube':
        // These are credit-based, not count-based
        // Check credits instead
        used = 0;
        limit = usage.credits_balance; // Use credits as the limit check
        break;
    }

    const remaining = Math.max(0, limit - used);
    const allowed = remaining > 0;
    const needsRefill = !allowed;

    return { allowed, remaining, limit, needsRefill };
  }, [usage]);

  const incrementUsage = useCallback(async (feature: FeatureType): Promise<boolean> => {
    if (!usage || !userId) return false;

    const check = checkFeatureUsage(feature);
    if (!check.allowed) {
      return false;
    }

    try {
      let updateField = '';
      switch (feature) {
        case 'photo_source':
          updateField = 'photo_sources_used';
          break;
        case 'podcast':
          updateField = 'podcasts_generated';
          break;
        case 'text_ask':
          updateField = 'text_asks_used';
          break;
        case 'photo_ask':
          updateField = 'photo_asks_used';
          break;
        case 'youtube':
          updateField = 'youtube_requests';
          break;
      }

      // Try to call RPC function (online)
      try {
        const { data, error } = await supabase.rpc('increment_usage', {
          p_user_id: userId,
          p_feature: updateField,
        });

        if (error) throw error;

        // The RPC returns boolean - false if limit reached
        const allowed = data as boolean;

        if (!allowed) {
          console.log('Usage limit reached for', feature);
          return false;
        }

        // Refresh usage data
        await refreshUsage();
        return true;
      } catch (error) {
        // Network error - increment locally and mark for sync
        console.log('📡 Offline: tracking usage increment locally');

        // Update local usage immediately
        const updatedUsage = { ...usage };
        if (feature === 'photo_source') {
          updatedUsage.photo_sources_used = (updatedUsage.photo_sources_used || 0) + 1;
        } else if (feature === 'podcast') {
          updatedUsage.podcasts_generated = (updatedUsage.podcasts_generated || 0) + 1;
        }

        setUsage(updatedUsage);
        await AsyncStorage.setItem(`usage_${userId}`, JSON.stringify(updatedUsage));

        // Track pending increment for sync later
        const pendingKey = `pending_usage_${userId}`;
        const existing = await AsyncStorage.getItem(pendingKey);
        const pending = existing ? JSON.parse(existing) : {};

        if (feature === 'photo_source') {
          pending.photo_sources = (pending.photo_sources || 0) + 1;
        } else if (feature === 'podcast') {
          pending.podcasts = (pending.podcasts || 0) + 1;
        }

        await AsyncStorage.setItem(pendingKey, JSON.stringify(pending));
        return true;
      }
    } catch (error) {
      console.error('Error incrementing usage:', error);
      return false;
    }
  }, [usage, userId, checkFeatureUsage, refreshUsage]);

  const recordAdImpression = useCallback(async () => {
    if (!userId || !usage) return;

    try {
      const { error } = await supabase
        .from('user_usage_tracking')
        .update({
          ad_impressions: usage.adImpressions + 1,
          estimated_revenue_cents: usage.estimatedRevenueCents + 50, // ~$0.50 per rewarded ad
          updated_at: new Date().toISOString(),
        })
        .eq('id', usage.id);

      if (error) throw error;
      await refreshUsage();
    } catch (error) {
      console.error('Error recording ad impression:', error);
    }
  }, [userId, usage, refreshUsage]);

  const watchAd = useCallback(async (creditsToGrant: number = 5): Promise<boolean> => {
    if (!userId) return false;

    try {
      console.log(`[WATCH-AD] Granting ${creditsToGrant} credits for watching ad`);

      // Call add_credits RPC to grant credits
      const { data, error } = await supabase.rpc('add_credits', {
        p_user_id: userId,
        p_amount: creditsToGrant,
      });

      if (error) {
        console.error('[WATCH-AD] Error granting credits:', error);
        return false;
      }

      // The server returns false when the monthly ad reward limit is reached
      if (data === false) {
        console.log('[WATCH-AD] Monthly ad reward limit reached, no credits granted');
        return false;
      }

      console.log('[WATCH-AD] Credits granted successfully');

      // Refresh usage data to show new balance
      await refreshUsage();
      return true;
    } catch (error) {
      console.error('[WATCH-AD] Exception:', error);
      return false;
    }
  }, [userId, refreshUsage]);

  return (
    <UsageTrackingContext.Provider
      value={{
        usage,
        loading,
        checkFeatureUsage,
        incrementUsage,
        recordAdImpression,
        watchAd,
        refreshUsage,
      }}
    >
      {children}
    </UsageTrackingContext.Provider>
  );
};

export const useUsageTracking = () => {
  const context = useContext(UsageTrackingContext);
  if (context === undefined) {
    throw new Error('useUsageTracking must be used within a UsageTrackingProvider');
  }
  return context;
};
