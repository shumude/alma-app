import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.39.3';

/**
 * Cost tracking utility for edge functions
 * Logs API costs to usage_events table and updates user_usage_tracking
 */

export interface CostTrackingOptions {
  userId: string;
  eventType: 'notes' | 'practice' | 'podcast_outline' | 'podcast_script' | 'podcast_audio' | 'qa' | 'outline' | 'compress' | 'transcribe' | 'youtube_request';
  sourceType?: 'text' | 'photo';
  provider: 'openrouter' | 'deepinfra' | 'replicate' | 'openai' | 'rapidapi';
  model?: string;
  costDollars: number;
  tokenUsage?: {
    prompt_tokens?: number;
    completion_tokens?: number;
    total_tokens?: number;
    cached_tokens?: number;
    reasoning_tokens?: number;
  };
  metadata?: Record<string, any>;
}

/**
 * Extract user ID from Supabase auth header
 */
export async function getUserId(req: Request): Promise<string | null> {
  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      // No auth header is expected for some calls (e.g., service role)
      return null;
    }

    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseKey = Deno.env.get('SUPABASE_ANON_KEY');

    if (!supabaseUrl || !supabaseKey) {
      console.warn('Missing Supabase credentials for auth extraction');
      return null;
    }

    const supabase = createClient(supabaseUrl, supabaseKey, {
      global: {
        headers: {
          Authorization: authHeader
        }
      }
    });

    const { data: { user }, error } = await supabase.auth.getUser();

    if (error) {
      // Only log non-auth errors (auth errors are expected when token is invalid/expired)
      if (error.name !== 'AuthSessionMissingError' && error.status !== 400) {
        console.warn('Failed to get user from auth header:', error.message);
      }
      return null;
    }

    if (!user) {
      return null;
    }

    return user.id;
  } catch (error) {
    // Silently return null for auth-related errors
    const isAuthError = error?.name === 'AuthSessionMissingError' ||
                        error?.status === 400 ||
                        error?.message?.includes('Auth session');
    if (!isAuthError) {
      console.error('Error extracting user ID:', error);
    }
    return null;
  }
}

/**
 * Log cost event to usage_events table
 * Uses service role key to bypass RLS
 */
export async function logCost(options: CostTrackingOptions): Promise<boolean> {
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error('Missing Supabase credentials for cost tracking');
      return false;
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Insert usage event
    const { error } = await supabase.from('usage_events').insert({
      user_id: options.userId,
      event_type: options.eventType,
      source_type: options.sourceType || null,
      provider: options.provider,
      model: options.model || null,
      cost_dollars: options.costDollars,
      token_usage: options.tokenUsage || null,
      metadata: options.metadata || null
    });

    if (error) {
      console.error('Failed to log cost event:', error);
      return false;
    }

    console.log(`💰 Logged cost: $${options.costDollars.toFixed(6)} for ${options.eventType} (user: ${options.userId})`);
    return true;
  } catch (error) {
    console.error('Exception logging cost:', error);
    return false;
  }
}

/**
 * Increment usage counter for a feature
 * Updates user_usage_tracking table
 */
export async function incrementUsage(
  userId: string,
  feature: 'photo_sources_used' | 'podcasts_generated' | 'text_asks_used' | 'photo_asks_used' | 'youtube_requests',
  tier: 'free' | 'pro' = 'free'
): Promise<boolean> {
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseServiceKey) {
      console.error('Missing Supabase credentials for usage tracking');
      return false;
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Get or create tracking record for current month
    const { data: trackingId, error: funcError } = await supabase
      .rpc('get_or_create_usage_tracking', {
        p_user_id: userId,
        p_tier: tier
      });

    if (funcError) {
      console.error('Failed to get/create usage tracking:', funcError);
      return false;
    }

    // Increment the feature counter
    const { error: updateError } = await supabase
      .from('user_usage_tracking')
      .update({
        [feature]: supabase.rpc('increment', { column: feature }),
        updated_at: new Date().toISOString()
      })
      .eq('id', trackingId);

    if (updateError) {
      console.error('Failed to increment usage:', updateError);
      return false;
    }

    console.log(`📊 Incremented ${feature} for user ${userId}`);
    return true;
  } catch (error) {
    console.error('Exception incrementing usage:', error);
    return false;
  }
}

/**
 * Check if user has exceeded their usage limit for a feature
 */
export async function checkUsageLimit(
  userId: string,
  feature: 'photo_sources_used' | 'podcasts_generated' | 'text_asks_used' | 'photo_asks_used'
): Promise<{ allowed: boolean; current: number; limit: number }> {
  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL');
    const supabaseServiceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseServiceKey) {
      throw new Error('Missing Supabase credentials');
    }

    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Get current month's tracking record
    const periodStart = new Date();
    periodStart.setDate(1);
    periodStart.setHours(0, 0, 0, 0);

    const { data, error } = await supabase
      .from('user_usage_tracking')
      .select('*')
      .eq('user_id', userId)
      .eq('period_start', periodStart.toISOString().split('T')[0])
      .single();

    if (error && error.code !== 'PGRST116') { // PGRST116 = no rows
      console.error('Failed to check usage limit:', error);
      return { allowed: false, current: 0, limit: 0 };
    }

    if (!data) {
      // No tracking record yet - user is within limits
      return { allowed: true, current: 0, limit: feature.includes('photo_sources') ? 10 : 4 };
    }

    const limitField = feature.replace('_used', '_limit') as keyof typeof data;
    const current = data[feature] || 0;
    const limit = data[limitField] || 0;

    return {
      allowed: current < limit,
      current,
      limit
    };
  } catch (error) {
    console.error('Exception checking usage limit:', error);
    return { allowed: false, current: 0, limit: 0 };
  }
}

/**
 * Helper to extract cost from OpenRouter response
 */
export function extractOpenRouterCost(response: any): {
  cost: number;
  tokenUsage?: any;
} {
  const cost = response?.usage?.cost || 0;
  const tokenUsage = response?.usage ? {
    prompt_tokens: response.usage.prompt_tokens,
    completion_tokens: response.usage.completion_tokens,
    total_tokens: response.usage.total_tokens,
    cached_tokens: response.usage.prompt_tokens_details?.cached_tokens,
    reasoning_tokens: response.usage.completion_tokens_details?.reasoning_tokens
  } : undefined;

  return { cost, tokenUsage };
}

/**
 * Helper to extract cost from DeepInfra response
 */
export function extractDeepInfraCost(response: any): number {
  return response?.inference_status?.cost || 0;
}

/**
 * Convert cost in dollars to credits
 * 7000 credits = $1
 */
export function costToCredits(costDollars: number): number {
  if (costDollars <= 0) return 0;
  const CREDITS_PER_DOLLAR = 7000;
  const credits = costDollars * CREDITS_PER_DOLLAR;
  return Math.max(1, Math.ceil(credits));
}
