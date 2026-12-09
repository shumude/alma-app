import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';
import { supabase } from '../config/supabase';
import { UserUsageTracking, FeatureType, UsageCheckResult, CreditFeatureType, CountFeatureType } from '../types/usage';
import { CREDITS_PER_AD } from '../config/credits';

interface CreditContextType {
  usage: UserUsageTracking | null;
  loading: boolean;
  checkCredits: (minimumRequired: number) => UsageCheckResult;
  useCountFeature: (feature: CountFeatureType) => Promise<boolean>;
  watchAd: () => Promise<boolean>;
  refreshUsage: () => Promise<void>;
}

const CreditContext = createContext<CreditContextType | undefined>(undefined);

export const CreditProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [usage, setUsage] = useState<UserUsageTracking | null>(null);
  const [loading, setLoading] = useState(true);
  const [userId, setUserId] = useState<string | null>(null);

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

      console.log('[CreditContext] Fetching usage for user:', uid);

      const now = new Date();
      const periodStart = new Date(now.getFullYear(), now.getMonth(), 1);
      const periodEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);

      console.log('[CreditContext] Looking for period:', periodStart.toISOString(), 'to', periodEnd.toISOString());

      const { data, error } = await supabase
        .from('user_usage_public')
        .select('*')
        .eq('user_id', uid)
        .gte('period_start', periodStart.toISOString())
        .lte('period_end', periodEnd.toISOString())
        .single();

      console.log('[CreditContext] Query result:', { data, error });

      if (error && error.code !== 'PGRST116') {
        console.error('[CreditContext] Query error:', error);
        throw error;
      }

      if (!data) {
        console.log('[CreditContext] No data found, creating new record...');
        const { data: newUsage, error: createError } = await supabase
          .rpc('get_or_create_usage_tracking', { p_user_id: uid });

        console.log('[CreditContext] RPC result:', { newUsage, createError });

        if (createError) throw createError;
        setUsage(newUsage as UserUsageTracking);
      } else {
        console.log('[CreditContext] Found existing data:', data);
        setUsage(data as UserUsageTracking);
      }
    } catch (error) {
      console.error('[CreditContext] Error fetching usage data:', error);
    } finally {
      setLoading(false);
    }
  };

  const refreshUsage = useCallback(async () => {
    if (userId) {
      await fetchUsageData(userId);
    }
  }, [userId]);

  /**
   * Check if user has enough credits
   * Used before making API calls to show low balance warnings
   *
   * @param minimumRequired - Minimum credits needed (optional, defaults to 1)
   */
  const checkCredits = useCallback((minimumRequired: number = 1): UsageCheckResult => {
    if (!usage) {
      return { allowed: false, remaining: 0, limit: 0, needsRefill: true };
    }

    const canAfford = usage.credits_balance >= minimumRequired;

    return {
      allowed: canAfford,
      remaining: usage.credits_balance,
      limit: usage.credits_limit,
      needsRefill: !canAfford,
    };
  }, [usage]);

  /**
   * Check count-based feature limits (photo_source, podcast)
   */
  const checkCountLimit = useCallback((feature: CountFeatureType): UsageCheckResult => {
    if (!usage) {
      return { allowed: false, remaining: 0, limit: 0, needsRefill: true };
    }

    let used = 0;
    let limit = 0;

    if (feature === 'photo_source') {
      used = usage.photo_sources_used;
      limit = usage.photo_sources_limit;
    } else if (feature === 'podcast') {
      used = usage.podcasts_generated;
      limit = usage.podcasts_limit;
    }

    const remaining = Math.max(0, limit - used);
    const allowed = remaining > 0;

    return { allowed, remaining, limit, needsRefill: !allowed };
  }, [usage]);

  // Credit deduction is now handled server-side in edge functions
  // Edge functions check credits, process requests, and deduct automatically

  /**
   * Use a count-based feature (photo_source, podcast)
   */
  const useCountFeature = useCallback(async (feature: CountFeatureType): Promise<boolean> => {
    if (!usage || !userId) return false;

    const check = checkCountLimit(feature);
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
  }, [usage, userId, checkCountLimit, refreshUsage]);

  const watchAd = useCallback(async (): Promise<boolean> => {
    if (!userId) return false;

    try {
      const { data, error } = await supabase.rpc('add_credits_from_ad', {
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
    <CreditContext.Provider
      value={{
        usage,
        loading,
        checkCredits,
        useCountFeature,
        watchAd,
        refreshUsage,
      }}
    >
      {children}
    </CreditContext.Provider>
  );
};

export const useCredits = () => {
  const context = useContext(CreditContext);
  if (context === undefined) {
    throw new Error('useCredits must be used within a CreditProvider');
  }
  return context;
};
