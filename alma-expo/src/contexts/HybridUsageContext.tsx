import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../config/supabase';
import { UserUsageTracking, FeatureType, UsageCheckResult, CreditFeatureType, CountFeatureType } from '../types/usage';

interface HybridUsageContextType {
  usage: UserUsageTracking | null;
  loading: boolean;
  checkFeatureUsage: (feature: FeatureType) => UsageCheckResult;
  useFeature: (feature: FeatureType) => Promise<boolean>;
  watchAd: () => Promise<boolean>;
  refreshUsage: () => Promise<void>;
}

const HybridUsageContext = createContext<HybridUsageContextType | undefined>(undefined);

// Credit costs for each feature
const CREDIT_COSTS: Record<CreditFeatureType, number> = {
  text_ask: 1,      // 1 credit per text question
  photo_ask: 5,     // 5 credits per photo question
  youtube: 10,      // 10 credits per YouTube import
};

export const HybridUsageProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [usage, setUsage] = useState<UserUsageTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

  // Initialize usage tracking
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

      const now = new Date();
      const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      // Use secure view that hides costs and detailed usage
      const { data, error } = await supabase
        .from('user_usage_public')
        .select('*')
        .eq('user_id', uid)
        .gte('period_start', periodStart.toISOString())
        .lte('period_end', periodEnd.toISOString())
        .single();

      if (error && error.code !== 'PGRST116') {
        throw error;
      }

      if (!data) {
        // Create new usage record using RPC
        const { data: newUsage, error: createError } = await supabase
          .rpc('get_or_create_usage_tracking', { p_user_id: uid });

        if (createError) throw createError;
        setUsage(newUsage as UserUsageTracking);
      } else {
        setUsage(data as UserUsageTracking);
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

    // Check if this is a credit-based feature
    if (feature === 'text_ask' || feature === 'photo_ask' || feature === 'youtube') {
      const cost = CREDIT_COSTS[feature as CreditFeatureType];
      const canAfford = usage.creditsBalance >= cost;

      return {
        allowed: canAfford,
        remaining: usage.creditsBalance,
        limit: usage.creditsLimit,
        needsRefill: !canAfford,
      };
    }

    // Count-based features (photo_source, podcast)
    let used = 0;
    let limit = 0;

    if (feature === 'photo_source') {
      used = usage.photoSourcesUsed;
      limit = usage.photoSourcesLimit;
    } else if (feature === 'podcast') {
      used = usage.podcastsGenerated;
      limit = usage.podcastsLimit;
    }

    const remaining = Math.max(0, limit - used);
    const allowed = remaining > 0;

    return { allowed, remaining, limit, needsRefill: !allowed };
  }, [usage]);

  const useFeature = useCallback(async (feature: FeatureType): Promise<boolean> => {
    if (!usage || !userId) return false;

    const check = checkFeatureUsage(feature);
    if (!check.allowed) {
      return false;
    }

    try {
      // Credit-based features
      if (feature === 'text_ask' || feature === 'photo_ask' || feature === 'youtube') {
        const cost = CREDIT_COSTS[feature as CreditFeatureType];

        const { data, error } = await supabase.rpc('spend_credits', {
          p_user_id: userId,
          p_amount: cost,
          p_action_type: feature,
        });

        if (error) throw error;

        const result = data as { success: boolean };
        if (!result.success) {
          return false;
        }
      }
      // Count-based features
      else {
        const field = feature === 'photo_source' ? 'photo_sources_used' : 'podcasts_generated';

        const { data, error } = await supabase.rpc('increment_specific_usage', {
          p_user_id: userId,
          p_feature: field,
        });

        if (error) throw error;

        const allowed = data as boolean;
        if (!allowed) {
          return false;
        }
      }

      // Refresh usage data
      await refreshUsage();
      return true;
    } catch (error) {
      console.error('Error using feature:', error);
      return false;
    }
  }, [usage, userId, checkFeatureUsage, refreshUsage]);

  const watchAd = useCallback(async (): Promise<boolean> => {
    if (!userId) return false;

    try {
      const { data, error } = await supabase.rpc('add_credits', {
        p_user_id: userId,
        p_amount: 5, // 5 credits per ad
      });

      if (error) throw error;

      await refreshUsage();
      return true;
    } catch (error) {
      console.error('Error adding credits from ad:', error);
      return false;
    }
  }, [userId, refreshUsage]);

  return (
    <HybridUsageContext.Provider
      value={{
        usage,
        loading,
        checkFeatureUsage,
        useFeature,
        watchAd,
        refreshUsage,
      }}
    >
      {children}
    </HybridUsageContext.Provider>
  );
};

export const useHybridUsage = () => {
  const context = useContext(HybridUsageContext);
  if (context === undefined) {
    throw new Error('useHybridUsage must be used within a HybridUsageProvider');
  }
  return context;
};

// Export credit costs for UI display if needed
export { CREDIT_COSTS };
