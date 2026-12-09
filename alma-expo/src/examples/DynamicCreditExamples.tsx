/**
 * DYNAMIC CREDIT SYSTEM - Integration Examples
 *
 * Credits are calculated from ACTUAL API costs, not hardcoded values.
 * Flow: Check estimate → Make API call → Deduct actual cost
 */

import React, { useState } from 'react';
import { View, Text, Button, Alert, Modal, StyleSheet } from 'react';
import { useDynamicCredit } from '../contexts/DynamicCreditContext';
import { HybridRewardedAd } from '../components/HybridRewardedAd';

// ============================================================================
// EXAMPLE 1: Ask Text Question (Dynamic Cost)
// ============================================================================

export function DynamicTextQuestionExample() {
  const { checkFeatureUsage, useFeatureWithCost, estimatedCredits } = useDynamicCredit();
  const [showAdModal, setShowAdModal] = useState(false);

  const handleAskQuestion = async () => {
    // Step 1: Check if user has enough credits (based on estimate)
    const check = checkFeatureUsage('text_ask');

    if (!check.allowed) {
      Alert.alert(
        'Out of Credits',
        `You need at least ${estimatedCredits.text_ask} credit. Watch an ad to get more!`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Watch Ad', onPress: () => setShowAdModal(true) },
        ]
      );
      return;
    }

    try {
      // Step 2: Make API call to your edge function
      const response = await fetch('https://YOUR_PROJECT.supabase.co/functions/v1/qa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer YOUR_ANON_KEY`,
        },
        body: JSON.stringify({
          question: 'What is this about?',
          source_id: 'source-uuid',
        }),
      });

      const data = await response.json();

      // Step 3: Extract actual cost from response
      // Your edge function already returns this from OpenRouter
      const actualCost = data.usage?.cost || 0; // e.g., 0.00003

      console.log('Actual API cost:', actualCost);

      // Step 4: Deduct credits based on ACTUAL cost
      const success = await useFeatureWithCost('text_ask', actualCost);

      if (!success) {
        Alert.alert('Error', 'Failed to deduct credits. Contact support.');
        return;
      }

      // Step 5: Show answer to user
      Alert.alert('Answer', data.answer);
    } catch (error) {
      console.error('Error asking question:', error);
      Alert.alert('Error', 'Failed to ask question. Please try again.');
    }
  };

  return (
    <View style={styles.container}>
      <Text>Estimated cost: ~{estimatedCredits.text_ask} credit</Text>
      <Text style={styles.note}>Actual cost varies based on question complexity</Text>
      <Button title="Ask Question" onPress={handleAskQuestion} />

      <Modal visible={showAdModal} onRequestClose={() => setShowAdModal(false)}>
        <HybridRewardedAd onRefillComplete={() => setShowAdModal(false)} />
      </Modal>
    </View>
  );
}

// ============================================================================
// EXAMPLE 2: Photo Question (Higher Dynamic Cost)
// ============================================================================

export function DynamicPhotoQuestionExample() {
  const { checkFeatureUsage, useFeatureWithCost, estimatedCredits } = useDynamicCredit();
  const [showAdModal, setShowAdModal] = useState(false);

  const handleAskPhotoQuestion = async () => {
    const check = checkFeatureUsage('photo_ask');

    if (!check.allowed) {
      Alert.alert(
        'Out of Credits',
        `Photo questions cost ~${estimatedCredits.photo_ask} credit. You have ${check.remaining}.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Watch Ad', onPress: () => setShowAdModal(true) },
        ]
      );
      return;
    }

    try {
      // API call with photos
      const response = await fetch('https://YOUR_PROJECT.supabase.co/functions/v1/qa', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer YOUR_ANON_KEY`,
        },
        body: JSON.stringify({
          question: 'What does this image show?',
          source_id: 'photo-source-uuid',
          has_images: true,
        }),
      });

      const data = await response.json();

      // Extract actual cost (will be higher for vision model)
      const actualCost = data.usage?.cost || 0; // e.g., 0.0001

      console.log('Photo question actual cost:', actualCost);

      // Deduct based on actual cost
      const success = await useFeatureWithCost('photo_ask', actualCost);

      if (!success) {
        Alert.alert('Error', 'Insufficient credits after processing.');
        return;
      }

      Alert.alert('Answer', data.answer);
    } catch (error) {
      console.error('Error:', error);
    }
  };

  return (
    <View style={styles.container}>
      <Text>Estimated cost: ~{estimatedCredits.photo_ask} credit</Text>
      <Button title="Ask Photo Question" onPress={handleAskPhotoQuestion} />

      <Modal visible={showAdModal} onRequestClose={() => setShowAdModal(false)}>
        <HybridRewardedAd onRefillComplete={() => setShowAdModal(false)} />
      </Modal>
    </View>
  );
}

// ============================================================================
// EXAMPLE 3: Generate Podcast (Uses Count, NOT Credits)
// ============================================================================

export function GeneratePodcastExample({ navigation }: any) {
  const { checkFeatureUsage, useCountFeature } = useDynamicCredit();

  const handleGeneratePodcast = async () => {
    // Podcasts use specific limit (8/month), NOT credits
    const check = checkFeatureUsage('podcast');

    if (!check.allowed) {
      Alert.alert(
        'Podcast Limit Reached',
        `Free users get ${check.limit} podcasts per month. Upgrade to Pro!`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Upgrade', onPress: () => navigation.navigate('Upgrade') },
        ]
      );
      return;
    }

    // Increment podcast count (before API call to prevent double-spend)
    const success = await useCountFeature('podcast');
    if (!success) {
      Alert.alert('Error', 'Failed to increment podcast count.');
      return;
    }

    // Navigate to podcast generator
    // Note: Podcast generation costs are tracked in usage_events but
    // don't deduct from credits - they use the monthly limit instead
    navigation.navigate('PodcastGenerator');
  };

  return (
    <View style={styles.container}>
      <Text>Limit: 8 per month (not credit-based)</Text>
      <Button title="Generate Podcast" onPress={handleGeneratePodcast} />
    </View>
  );
}

// ============================================================================
// EXAMPLE 4: Upload Photo Source (Uses Count, NOT Credits)
// ============================================================================

export function UploadPhotoExample() {
  const { checkFeatureUsage, useCountFeature } = useDynamicCredit();

  const handleUploadPhoto = async () => {
    // Photo sources use specific limit (5/month), NOT credits
    const check = checkFeatureUsage('photo_source');

    if (!check.allowed) {
      Alert.alert(
        'Limit Reached',
        `Free users: ${check.limit} photos/month. Upgrade to Pro for unlimited!`
      );
      return;
    }

    // Increment count
    const success = await useCountFeature('photo_source');
    if (!success) return;

    // Process photo upload
    console.log('Photo source uploaded');
  };

  return (
    <View style={styles.container}>
      <Text>Limit: 5 per month (not credit-based)</Text>
      <Button title="Upload Photo Source" onPress={handleUploadPhoto} />
    </View>
  );
}

// ============================================================================
// EXAMPLE 5: How Edge Functions Should Return Cost
// ============================================================================

/**
 * Your edge functions should already return cost from OpenRouter.
 * Example response from your QA function:
 *
 * {
 *   "answer": "The document discusses...",
 *   "citations": [...],
 *   "usage": {
 *     "prompt_tokens": 1234,
 *     "completion_tokens": 567,
 *     "total_tokens": 1801,
 *     "cost": 0.00003  // ← This is what we use!
 *   }
 * }
 *
 * The client-side code extracts `data.usage.cost` and passes it to
 * `useFeatureWithCost(feature, actualCost)`.
 *
 * The actual cost is then converted to credits:
 * $0.00003 × 100 credits/$1 = 0.003 credits → rounds up to 1 credit
 */

// ============================================================================
// EXAMPLE 6: Display Current Usage
// ============================================================================

export function DynamicUsageDisplay() {
  const { usage, estimatedCredits } = useDynamicCredit();

  if (!usage) return <Text>Loading...</Text>;

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Your Credits</Text>

      <View style={styles.creditDisplay}>
        <Text style={styles.creditBalance}>{usage.creditsBalance}</Text>
        <Text style={styles.creditLabel}>credits available</Text>
      </View>

      <Text style={styles.subtitle}>Estimated Costs:</Text>
      <View style={styles.costList}>
        <View style={styles.costRow}>
          <Text>Text Question</Text>
          <Text>~{estimatedCredits.text_ask} credit</Text>
        </View>
        <View style={styles.costRow}>
          <Text>Photo Question</Text>
          <Text>~{estimatedCredits.photo_ask} credit</Text>
        </View>
        <View style={styles.costRow}>
          <Text>YouTube Import</Text>
          <Text>~{estimatedCredits.youtube} credit</Text>
        </View>
      </View>

      <Text style={styles.note}>
        💡 Actual cost varies. You're only charged for what you use!
      </Text>
    </View>
  );
}

// ============================================================================
// Styles
// ============================================================================

const styles = StyleSheet.create({
  container: {
    padding: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '600',
    marginTop: 16,
    marginBottom: 8,
  },
  note: {
    fontSize: 12,
    color: '#666',
    fontStyle: 'italic',
    marginTop: 8,
  },
  creditDisplay: {
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#F0F0F0',
    borderRadius: 12,
    marginBottom: 16,
  },
  creditBalance: {
    fontSize: 48,
    fontWeight: 'bold',
    color: '#007AFF',
  },
  creditLabel: {
    fontSize: 14,
    color: '#666',
  },
  costList: {
    backgroundColor: '#F8F8F8',
    borderRadius: 8,
    padding: 12,
  },
  costRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
  },
});
