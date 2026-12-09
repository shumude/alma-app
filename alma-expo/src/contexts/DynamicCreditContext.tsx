import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../config/supabase';
import { UserUsageTracking, FeatureType, UsageCheckResult, CreditFeatureType, CountFeatureType } from '../types/usage';
import { ESTIMATED_CREDITS, calculateCreditsFromResponse, CREDITS_PER_AD } from '../config/creditPricing';

interface DynamicCreditContextType {
  usage: UserUsageTracking | null;
  loading: boolean;
  checkFeatureUsage: (feature: FeatureType) => UsageCheckResult;
  useFeatureWithCost: (feature: CreditFeatureType, actualCostDollars: number) => Promise<boolean>;
  useCountFeature: (feature: CountFeatureType) => Promise<boolean>;
  watchAd: () => Promise<boolean>;
  refreshUsage: () => Promise<void>;
  estimatedCredits: typeof ESTIMATED_CREDITS;
}

const DynamicCreditContext = createContext<DynamicCreditContextType | undefined>(undefined);

export const DynamicCreditProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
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
      // Use estimated credits for UI display
      const estimatedCost = ESTIMATED_CREDITS[feature as keyof typeof ESTIMATED_CREDITS];
      const canAfford = usage.creditsBalance >= estimatedCost;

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

  /**
   * Use a credit-based feature with actual API cost
   * Call this AFTER you get the API response with actual cost
   *
   * @param feature - Feature type (text_ask, photo_ask, youtube)
   * @param actualCostDollars - Actual cost from API response (e.g., 0.00003)
   */
  const useFeatureWithCost = useCallback(async (
    feature: CreditFeatureType,
    actualCostDollars: number
  ): Promise<boolean> => {
    if (!usage || !userId) return false;

    // Calculate credits from actual cost
    const creditsNeeded = calculateCreditsFromResponse(actualCostDollars);

    // Check if user has enough credits
    if (usage.creditsBalance < creditsNeeded) {
      console.log(`Insufficient credits. Need ${creditsNeeded}, have ${usage.creditsBalance}`);
      return false;
    }

    try {
      const { data, error } = await supabase.rpc('spend_credits_by_cost', {
        p_user_id: userId,
        p_cost_dollars: actualCostDollars,
        p_action_type: feature,
      });

      if (error) throw error;

      const result = data as { success: boolean; credits_deducted?: number };

      if (!result.success) {
        console.log('Failed to deduct credits:', result);
        return false;
      }

      console.log(`Deducted ${result.credits_deducted} credits for $${actualCostDollars}`);

      // Refresh usage data
      await refreshUsage();
      return true;
    } catch (error) {
      console.error('Error using feature:', error);
      return false;
    }
  }, [usage, userId, refreshUsage]);

  /**
   * Use a count-based feature (photo_source, podcast)
   */
  const useCountFeature = useCallback(async (feature: CountFeatureType): Promise<boolean> => {
    if (!usage || !userId) return false;

    const check = checkFeatureUsage(feature);
    if (!check.allowed) {
      return false;
    }

    try {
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

      await refreshUsage();
      return true;
    } catch (error) {
      console.error('Error using count feature:', error);
      return false;
    }
  }, [usage, userId, checkFeatureUsage, refreshUsage]);

  const watchAd = useCallback(async (): Promise<boolean> => {
    if (!userId) return false;

    try {
      const { data, error } = await supabase.rpc('add_credits', {
        p_user_id: userId,
        p_amount: CREDITS_PER_AD,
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
    <DynamicCreditContext.Provider
      value={{
        usage,
        loading,
        checkFeatureUsage,
        useFeatureWithCost,
        useCountFeature,
        watchAd,
        refreshUsage,
        estimatedCredits: ESTIMATED_CREDITS,
      }}
    >
      {children}
    </DynamicCreditContext.Provider>
  );
};

export const useDynamicCredit = () => {
  const context = useContext(DynamicCreditContext);
  if (context === undefined) {
    throw new Error('useDynamicCredit must be used within a DynamicCreditProvider');
  }
  return context;
};
