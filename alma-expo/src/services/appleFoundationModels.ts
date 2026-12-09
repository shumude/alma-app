/**
 * Apple Foundation Models Service
 *
 * TypeScript wrapper for native Apple Foundation Models API
 * Provides on-device LLM capabilities on iOS 26+ with Apple Intelligence
 */

import { NativeModules, Platform } from 'react-native';

const { AppleFoundationModels } = NativeModules;

export interface AvailabilityResult {
  available: boolean;
  reason: 'ready' | 'apple_intelligence_not_enabled' | 'device_not_eligible' | 'unknown' | 'ios_not_supported';
}

export interface GenerateTextResult {
  answer: string;
  confidence: string;
  model: string;
}

export interface ChatHistoryEntry {
  question: string;
  answer: string;
}

class AppleFoundationModelsService {
  private availabilityCache: AvailabilityResult | null = null;
  private cacheTimestamp: number = 0;
  private readonly CACHE_TTL = 60000; // 1 minute

  /**
   * Check if Apple Foundation Models is available on this device
   */
  async checkAvailability(): Promise<AvailabilityResult> {
    // Return iOS not supported for non-iOS platforms
    if (Platform.OS !== 'ios') {
      return {
        available: false,
        reason: 'ios_not_supported',
      };
    }

    // Use cached result if fresh
    const now = Date.now();
    if (this.availabilityCache && (now - this.cacheTimestamp) < this.CACHE_TTL) {
      return this.availabilityCache;
    }

    try {
      const result = await AppleFoundationModels.checkAvailability();
      this.availabilityCache = result;
      this.cacheTimestamp = now;

      console.log('🍎 [Apple FM] Availability:', result);
      return result;
    } catch (error) {
      console.warn('🍎 [Apple FM] Availability check failed:', error);
      return {
        available: false,
        reason: 'unknown',
      };
    }
  }

  /**
   * Generate text using Apple Foundation Models
   */
  async generateText(
    prompt: string,
    context: string,
    chatHistory: ChatHistoryEntry[] = []
  ): Promise<GenerateTextResult> {
    // Check availability
    const availability = await this.checkAvailability();
    if (!availability.available) {
      throw new Error(`Apple Foundation Models not available: ${availability.reason}`);
    }

    console.log('🍎 [Apple FM] Generating response...');
    console.log(`   Question: "${prompt.substring(0, 50)}${prompt.length > 50 ? '...' : ''}"`);
    console.log(`   Context: ${context.length} chars`);
    console.log(`   History: ${chatHistory.length} entries`);

    try {
      const startTime = Date.now();

      let result;
      try {
        result = await AppleFoundationModels.generateText(
          prompt,
          context,
          chatHistory
        );
      } catch (nativeError: any) {
        console.error('❌ [Apple FM] Native module error:', nativeError);
        throw new Error(`Apple Foundation Models native error: ${nativeError.message || 'Unknown native error'}`);
      }

      const elapsed = Date.now() - startTime;
      console.log(`✅ [Apple FM] Response generated in ${elapsed}ms`);
      console.log(`   Answer length: ${result.answer?.length || 0} chars`);

      return result;
    } catch (error: any) {
      console.error('❌ [Apple FM] Generation failed:', error);
      throw error;
    }
  }

  /**
   * Reset the session (clears conversation context)
   */
  async resetSession(): Promise<void> {
    if (Platform.OS !== 'ios') return;

    try {
      await AppleFoundationModels.resetSession();
      console.log('🍎 [Apple FM] Session reset');
    } catch (error) {
      console.warn('🍎 [Apple FM] Failed to reset session:', error);
    }
  }

  /**
   * Prewarm the session (initialize model in background)
   */
  async prewarmSession(): Promise<void> {
    if (Platform.OS !== 'ios') return;

    const availability = await this.checkAvailability();
    if (!availability.available) return;

    try {
      await AppleFoundationModels.prewarmSession();
      console.log('🍎 [Apple FM] Session prewarmed');
    } catch (error) {
      console.warn('🍎 [Apple FM] Failed to prewarm session:', error);
    }
  }

  /**
   * Clear availability cache (force recheck)
   */
  clearCache(): void {
    this.availabilityCache = null;
    this.cacheTimestamp = 0;
  }
}

// Export singleton instance
export const appleFoundationModels = new AppleFoundationModelsService();
export default appleFoundationModels;
