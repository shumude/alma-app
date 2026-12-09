/**
 * LLM Router Service
 *
 * Intelligently routes LLM requests between:
 * 1. Apple Foundation Models (on-device, iOS 26+)
 * 2. Cloud API (fallback)
 *
 * Handles availability checking and graceful fallback
 */

import { appleFoundationModels, ChatHistoryEntry } from './appleFoundationModels';
import { api } from './api';
import { supabase } from '../config/supabase';

export interface LLMResponse {
  answer: string;
  confidence?: string;
  model: string;
}

// Feature flag: Enable/disable Apple Foundation Models
// Set to false to use cloud API only, true to enable on-device LLM
// Can be toggled via OTA updates
const USE_APPLE_FM = false;

class LLMRouter {
  /**
   * Ask a question with context and chat history
   * Routes between Apple Foundation Models (on-device) and cloud API
   */
  async ask(
    question: string,
    context: string,
    chatHistory: ChatHistoryEntry[] = []
  ): Promise<LLMResponse> {

    // Try Apple Foundation Models first (if enabled)
    if (USE_APPLE_FM) {
      try {
        console.log('🔀 [LLM Router] Checking Apple Foundation Models availability...');

        const availability = await appleFoundationModels.checkAvailability();

        if (availability.available) {
          console.log('✅ [LLM Router] Using Apple Foundation Models (on-device)');

          const result = await appleFoundationModels.generateText(
            question,
            context,
            chatHistory
          );

          // Detect refusal patterns and fall back to cloud if Apple FM refuses
          const isRefusal = this.detectRefusal(result.answer);
          if (isRefusal) {
            console.log('⚠️ [LLM Router] Apple FM refused the request, falling back to cloud');
            throw new Error('Refusal detected from Apple FM');
          }

          return {
            answer: result.answer,
            confidence: result.confidence,
            model: 'apple_foundation_models',
          };
        } else {
          console.log(`⚠️ [LLM Router] Apple FM unavailable: ${availability.reason}`);
        }
      } catch (error) {
        console.warn('⚠️ [LLM Router] Apple Foundation Models attempt failed:', error);
      }
    } else {
      console.log('🔀 [LLM Router] Apple FM disabled (USE_APPLE_FM=false), using cloud API');
    }

    // Fallback to cloud API
    console.log('☁️ [LLM Router] Falling back to cloud API');

    try {
      // Get userId from current session to pass to edge function
      const { data: { user } } = await supabase.auth.getUser();
      const userId = user?.id;

      const result = await api.qa(question, context, chatHistory, undefined, undefined, userId);
      const answer = (result as any)?.answer;
      if (!answer) {
        throw new Error((result as any)?.error || 'Cloud API returned no answer');
      }

      return {
        answer,
        model: 'cloud_api',
      };
    } catch (error) {
      console.error('❌ [LLM Router] Cloud API failed:', error);
      throw new Error('Failed to get response from both Apple FM and cloud API');
    }
  }

  /**
   * Check if Apple Foundation Models is available
   * Useful for debugging/status checks
   */
  async checkAppleFMAvailability() {
    return await appleFoundationModels.checkAvailability();
  }

  /**
   * Reset Apple Foundation Models session
   * Call this when starting a new conversation
   */
  async resetSession() {
    await appleFoundationModels.resetSession();
    console.log('🔀 [LLM Router] Session reset');
  }

  /**
   * Prewarm Apple Foundation Models
   * Call this on app startup to reduce first-query latency
   */
  async prewarm() {
    try {
      await appleFoundationModels.prewarmSession();
      console.log('🔀 [LLM Router] Apple FM prewarmed');
    } catch (error) {
      console.warn('🔀 [LLM Router] Prewarm failed (may not be available):', error);
    }
  }

  /**
   * Check if Apple Foundation Models will be used for the next request
   * Used to determine appropriate context limits
   */
  async willUseAppleFM(): Promise<boolean> {
    if (!USE_APPLE_FM) {
      return false;
    }

    try {
      const availability = await appleFoundationModels.checkAvailability();
      return availability.available;
    } catch {
      return false;
    }
  }

  /**
   * Detect refusal patterns in Apple FM responses
   * Returns true if the response appears to be a refusal
   */
  private detectRefusal(response: string): boolean {
    if (!response) return true;

    // Check for common refusal patterns
    const refusalPatterns = [
      /can't assist/i,
      /unable to help/i,
      /cannot provide/i,
      /i'm not able to/i,
      /i cannot/i,
      /i don't have/i,
      /not appropriate/i,
      /cannot assist/i,
    ];

    // Consider very short responses as potential refusals
    if (response.length < 30) {
      return refusalPatterns.some(pattern => pattern.test(response));
    }

    return false;
  }
}

// Export singleton instance
export const llmRouter = new LLMRouter();
export default llmRouter;
