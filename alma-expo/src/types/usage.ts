// Hybrid system: Specific limits for photos/podcasts, generic credits for everything else

export interface UserUsageTracking {
  id: string;
  user_id: string;
  period_start: string;
  period_end: string;
  tier: 'free' | 'plus';

  // Specific limits (shown to users)
  photo_sources_used: number;
  photo_sources_limit: number;
  podcasts_generated: number;
  podcasts_limit: number;

  // Generic credits (shown to users)
  credits_balance: number;
  credits_limit: number;
  credits_earned_from_ads: number;

  // Timestamps
  created_at: string;
  updated_at: string;

  // Note: Usage breakdown (text_asks_used, photo_asks_used, youtube_requests) is
  // tracked server-side for analytics but NOT exposed to clients.
  // Note: Financial data (total_cost_cents, estimated_revenue_cents) is hidden.
}

// Feature types: split into credit-based and count-based
export type CreditFeatureType = 'text_ask' | 'photo_ask' | 'youtube';
export type CountFeatureType = 'photo_source' | 'podcast';
export type FeatureType = CreditFeatureType | CountFeatureType;

export interface UsageCheckResult {
  allowed: boolean;
  remaining: number;
  limit: number;
  needsRefill: boolean;
}
