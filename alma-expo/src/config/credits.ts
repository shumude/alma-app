/**
 * Credit Configuration
 *
 * All credit costs are determined by the server based on actual API usage.
 * Client only knows about starting allocations and limits.
 */

/**
 * Free tier monthly credit allocation
 */
export const FREE_TIER_CREDITS = 100;

/**
 * Credits granted per rewarded ad view
 * Monthly limit: users can only earn up to 100 credits from ads per month
 */
export const CREDITS_PER_AD = 100;

/**
 * Monthly ad reward limit
 * Users can earn up to 100 credits from ads per calendar month
 */
export const AD_REWARD_MONTHLY_LIMIT = 100;

/**
 * Feature-specific monthly limits (not credit-based)
 */
export const MONTHLY_LIMITS = {
  photo_sources: 5,
  podcasts: 8,
} as const;
