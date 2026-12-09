/**
 * HYBRID CREDIT SYSTEM - Integration Examples
 *
 * This shows how to integrate the hybrid system:
 * - Generic credits for: questions (text/photo), YouTube
 * - Specific limits for: photo sources (5/month), podcasts (8/month)
 */

import React, { useState } from 'react';
import { View, Text, Button, Alert, Modal, StyleSheet } from 'react-native';
import { useHybridUsage, CREDIT_COSTS } from '../contexts/HybridUsageContext';
import { HybridRewardedAd } from '../components/HybridRewardedAd';

// ============================================================================
// EXAMPLE 1: Ask a Text Question (uses credits)
// ============================================================================

export function AskTextQuestionExample() {
  const { checkFeatureUsage, useFeature } = useHybridUsage();
  const [showAdModal, setShowAdModal] = useState(false);

  const handleAskQuestion = async () => {
    // Step 1: Check if user has enough credits
    const check = checkFeatureUsage('text_ask');

    if (!check.allowed) {
      Alert.alert(
        'Out of Credits',
        `You need ${CREDIT_COSTS.text_ask} credit to ask a question. Watch an ad to get 5 credits!`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Watch Ad', onPress: () => setShowAdModal(true) },
        ]
      );
      return;
    }

    // Step 2: Use the feature (deducts credits)
    const success = await useFeature('text_ask');

    if (!success) {
      Alert.alert('Error', 'Failed to ask question. Please try again.');
      return;
    }

    // Step 3: Make API call (credits already deducted)
    try {
      const response = await fetch('/api/qa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: 'What is this about?' }),
      });

      const data = await response.json();
      console.log('Answer:', data.answer);
    } catch (error) {
      console.error('Error asking question:', error);
    }
  };

  return (
    <View style={styles.container}>
      <Text>Cost: {CREDIT_COSTS.text_ask} credit</Text>
      <Button title="Ask Text Question" onPress={handleAskQuestion} />

      <Modal visible={showAdModal} onRequestClose={() => setShowAdModal(false)}>
        <HybridRewardedAd
          onRefillComplete={() => setShowAdModal(false)}
          creditsToGrant={5}
        />
      </Modal>
    </View>
  );
}

// ============================================================================
// EXAMPLE 2: Ask a Photo Question (uses more credits)
// ============================================================================

export function AskPhotoQuestionExample() {
  const { checkFeatureUsage, useFeature } = useHybridUsage();
  const [showAdModal, setShowAdModal] = useState(false);

  const handleAskPhotoQuestion = async () => {
    const check = checkFeatureUsage('photo_ask');

    if (!check.allowed) {
      Alert.alert(
        'Out of Credits',
        `Photo questions cost ${CREDIT_COSTS.photo_ask} credits. You have ${check.remaining} credits remaining.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Watch Ad', onPress: () => setShowAdModal(true) },
        ]
      );
      return;
    }

    const success = await useFeature('photo_ask');
    if (!success) return;

    // Make API call with photo
    console.log('Photo question API call...');
  };

  return (
    <View style={styles.container}>
      <Text>Cost: {CREDIT_COSTS.photo_ask} credits</Text>
      <Button title="Ask Photo Question" onPress={handleAskPhotoQuestion} />

      <Modal visible={showAdModal} onRequestClose={() => setShowAdModal(false)}>
        <HybridRewardedAd onRefillComplete={() => setShowAdModal(false)} />
      </Modal>
    </View>
  );
}

// ============================================================================
// EXAMPLE 3: Upload Photo Source (specific limit, NOT credits)
// ============================================================================

export function UploadPhotoSourceExample() {
  const { checkFeatureUsage, useFeature } = useHybridUsage();

  const handleUploadPhoto = async () => {
    // Check specific limit (5 per month for free users)
    const check = checkFeatureUsage('photo_source');

    if (!check.allowed) {
      Alert.alert(
        'Limit Reached',
        `Free users can upload ${check.limit} photo sources per month. You've used all ${check.limit}. Upgrade to Pro for unlimited!`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Upgrade to Pro', onPress: () => {/* Navigate to upgrade */} },
        ]
      );
      return;
    }

    // Increment the count
    const success = await useFeature('photo_source');
    if (!success) return;

    // Upload photo
    console.log('Uploading photo source...');
    // API call to process photo
  };

  return (
    <View style={styles.container}>
      <Text>Limit: 5 per month (free tier)</Text>
      <Button title="Upload Photo Source" onPress={handleUploadPhoto} />
    </View>
  );
}

// ============================================================================
// EXAMPLE 4: Generate Podcast (specific limit, NOT credits)
// ============================================================================

export function GeneratePodcastExample({ navigation }: any) {
  const { checkFeatureUsage, useFeature } = useHybridUsage();

  const handleGeneratePodcast = async () => {
    // Check specific limit (8 per month for free users)
    const check = checkFeatureUsage('podcast');

    if (!check.allowed) {
      Alert.alert(
        'Podcast Limit Reached',
        `Free users get ${check.limit} podcasts per month. Upgrade to Pro for unlimited podcasts!`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Upgrade to Pro', onPress: () => navigation.navigate('Upgrade') },
        ]
      );
      return;
    }

    // Increment podcast count
    const success = await useFeature('podcast');
    if (!success) return;

    // Navigate to podcast generator
    navigation.navigate('PodcastGenerator');
  };

  return (
    <View style={styles.container}>
      <Text>Limit: 8 per month (free tier)</Text>
      <Button title="Generate Podcast" onPress={handleGeneratePodcast} />
    </View>
  );
}

// ============================================================================
// EXAMPLE 5: Import YouTube Video (uses credits)
// ============================================================================

export function ImportYouTubeExample() {
  const { checkFeatureUsage, useFeature } = useHybridUsage();
  const [showAdModal, setShowAdModal] = useState(false);

  const handleImportYouTube = async () => {
    const check = checkFeatureUsage('youtube');

    if (!check.allowed) {
      Alert.alert(
        'Out of Credits',
        `YouTube imports cost ${CREDIT_COSTS.youtube} credits. You have ${check.remaining} credits.`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Watch Ad', onPress: () => setShowAdModal(true) },
        ]
      );
      return;
    }

    const success = await useFeature('youtube');
    if (!success) return;

    // Make API call to import YouTube
    console.log('Importing YouTube video...');
  };

  return (
    <View style={styles.container}>
      <Text>Cost: {CREDIT_COSTS.youtube} credits</Text>
      <Button title="Import YouTube Video" onPress={handleImportYouTube} />

      <Modal visible={showAdModal} onRequestClose={() => setShowAdModal(false)}>
        <HybridRewardedAd onRefillComplete={() => setShowAdModal(false)} />
      </Modal>
    </View>
  );
}

// ============================================================================
// EXAMPLE 6: Display Current Usage
// ============================================================================

export function UsageDisplayExample() {
  const { usage, checkFeatureUsage } = useHybridUsage();

  if (!usage) {
    return <Text>Loading...</Text>;
  }

  const textAskCheck = checkFeatureUsage('text_ask');
  const photoCheck = checkFeatureUsage('photo_source');
  const podcastCheck = checkFeatureUsage('podcast');

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Your Usage</Text>

      {/* Credits */}
      <View style={styles.usageItem}>
        <Text style={styles.usageLabel}>💳 Credits:</Text>
        <Text style={styles.usageValue}>
          {usage.creditsBalance} / {usage.creditsLimit}
        </Text>
      </View>

      {/* Photo Sources */}
      <View style={styles.usageItem}>
        <Text style={styles.usageLabel}>📸 Photo Sources:</Text>
        <Text style={styles.usageValue}>
          {photoCheck.remaining} / {photoCheck.limit} remaining
        </Text>
      </View>

      {/* Podcasts */}
      <View style={styles.usageItem}>
        <Text style={styles.usageLabel}>🎙️ Podcasts:</Text>
        <Text style={styles.usageValue}>
          {podcastCheck.remaining} / {podcastCheck.limit} remaining
        </Text>
      </View>

      {/* Credits earned from ads */}
      <View style={styles.usageItem}>
        <Text style={styles.usageLabel}>Credits from Ads:</Text>
        <Text style={styles.usageValue}>{usage.creditsEarnedFromAds}</Text>
      </View>
    </View>
  );
}

// ============================================================================
// EXAMPLE 7: Proactive Low Credits Warning
// ============================================================================

export function LowCreditsWarningExample() {
  const { usage, checkFeatureUsage } = useHybridUsage();
  const [showAdModal, setShowAdModal] = useState(false);

  if (!usage) return null;

  const creditsPercentage = (usage.creditsBalance / usage.creditsLimit) * 100;
  const isLow = creditsPercentage < 20 && usage.creditsBalance > 0;

  return (
    <>
      {isLow && (
        <View style={styles.warningBox}>
          <Text style={styles.warningText}>
            ⚠️ Only {usage.creditsBalance} credits remaining!
          </Text>
          <Button
            title="Watch Ad for 5 Credits"
            onPress={() => setShowAdModal(true)}
          />
        </View>
      )}

      <Modal visible={showAdModal} onRequestClose={() => setShowAdModal(false)}>
        <HybridRewardedAd onRefillComplete={() => setShowAdModal(false)} />
      </Modal>
    </>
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
    marginBottom: 16,
  },
  usageItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5E5',
  },
  usageLabel: {
    fontSize: 14,
    color: '#666',
  },
  usageValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
  },
  warningBox: {
    backgroundColor: '#FFF3CD',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  warningText: {
    color: '#856404',
    marginBottom: 8,
  },
});
