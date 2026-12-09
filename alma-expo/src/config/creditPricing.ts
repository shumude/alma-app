/**
 * Credit Pricing Configuration
 *
 * Credits are derived from actual API costs.
 * This allows the credit system to automatically reflect real costs.
 */

// How many credits equal $1 of API cost
export const CREDITS_PER_DOLLAR = 7000;

/**
 * Convert API cost (in dollars) to credits
 *
 * Examples with CREDITS_PER_DOLLAR = 7000:
 * - $0.00003 (text ask) = 0.21 credits → rounds to 1 credit
 * - $0.0001 (photo ask) = 0.7 credits → rounds to 1 credit
 * - $0.00074 (brief notes) = 5.18 credits → rounds to 6 credits
 * - $0.00088 (standard notes) = 6.16 credits → rounds to 7 credits
 * - $0.00135 (practice) = 9.45 credits → rounds to 10 credits
 * - $0.0072 (5-min podcast) = 50.4 credits → rounds to 51 credits
 * - $0.0122 (15-min podcast) = 85.4 credits → rounds to 86 credits
 * - $0.02 (30-min podcast) = 140 credits
 *
 * @param costDollars - API cost in dollars
 * @returns Number of credits (always at least 1 for non-zero costs)
 */
export function costToCredits(costDollars: number): number {
  if (costDollars <= 0) return 0;

  const credits = costDollars * CREDITS_PER_DOLLAR;

  // Always charge at least 1 credit for any non-zero cost
  return Math.max(1, Math.ceil(credits));
}

/**
 * Convert credits back to approximate dollar value
 * Useful for displaying "This will cost approximately X credits"
 *
 * @param credits - Number of credits
 * @returns Approximate dollar value
 */
export function creditsToDollars(credits: number): number {
  return credits / CREDITS_PER_DOLLAR;
}

/**
 * Estimate credits for common operations based on your cost analysis
 * These are estimates shown to users BEFORE they make the request
 */
export const ESTIMATED_CREDITS = {
  // Questions (actual cost determined by API response)
  text_ask_min: costToCredits(0.00001),      // ~1 credit
  text_ask_max: costToCredits(0.00005),      // ~1 credit

  photo_ask_min: costToCredits(0.00005),     // ~1 credit
  photo_ask_max: costToCredits(0.00015),     // ~2 credits

  // Notes generation (from cost-analysis.md)
  notes_brief: costToCredits(0.00074),       // ~6 credits
  notes_standard: costToCredits(0.00088),    // ~7 credits
  notes_detailed: costToCredits(0.00112),    // ~8 credits
  notes_comprehensive: costToCredits(0.00156), // ~11 credits

  // Practice generation
  practice: costToCredits(0.00135),          // ~10 credits

  // YouTube (varies by length, estimate range)
  youtube_min: costToCredits(0.0001),        // ~1 credit
  youtube_max: costToCredits(0.001),         // ~7 credits

  // Display values (use conservative estimates for UI)
  text_ask: 1,        // Show users "~1 credit"
  photo_ask: 1,       // Show users "~1 credit"
  youtube: 5,         // Show users "~5 credits"
  notes: 7,           // Show users "~7 credits" (standard)
} as const;

/**
 * Free tier monthly credit allocation
 */
export const FREE_TIER_CREDITS = 100;

/**
 * Credits granted per rewarded ad view
 * Ad revenue: ~$0.50
 * Give user equivalent of $0.05 in credits = 350 credits
 * Your margin: $0.45 per ad (~90% profit)
 */
export const CREDITS_PER_AD = costToCredits(0.05); // 350 credits

/**
 * Calculate how many credits to deduct for an actual API response
 * This is called AFTER the API responds with actual cost
 *
 * @param actualCostDollars - Actual cost from API response
 * @returns Credits to deduct
 */
export function calculateCreditsFromResponse(actualCostDollars: number): number {
  return costToCredits(actualCostDollars);
}
