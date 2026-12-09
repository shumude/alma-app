/**
 * EXAMPLE: How to integrate usage tracking into your screens
 *
 * This file shows common patterns for integrating the usage tracking
 * and ad refill system into your existing features.
 */

import React, { useState } from 'react';
import { View, Text, Button, Alert, Modal, StyleSheet } from 'react-native';
import { useUsageTracking } from '../contexts/UsageTrackingContext';
import { RewardedAdRefill } from '../components/RewardedAdRefill';

// ============================================================================
// EXAMPLE 1: Checking limits before an action (Ask Question)
// ============================================================================

export function AskQuestionExample() {
  const { checkFeatureUsage, incrementUsage } = useUsageTracking();
  const [showAdModal, setShowAdModal] = useState(false);
  const [question, setQuestion] = useState('');

  const handleAskQuestion = async () => {
    // Step 1: Check if user has remaining quota
    const check = checkFeatureUsage('text_ask');

    if (!check.allowed) {
      Alert.alert(
        'Out of Questions',
        `You've used all ${check.limit} questions this month. Watch an ad to get 5 more!`,
        [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Watch Ad', onPress: () => setShowAdModal(true) },
        ]
      );
      return;
    }

    // Step 2: Increment usage (this also checks limits server-side)
    const allowed = await incrementUsage('text_ask');

    if (!allowed) {
      // Server-side limit reached (race condition protection)
      setShowAdModal(true);
      return;
    }

    // Step 3: Make API call (usage already incremented)
    try {
      const response = await fetch('/api/qa', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });

      const data = await response.json();
      console.log('Answer:', data.answer);
    } catch (error) {
      console.error('Error asking question:', error);
      Alert.alert('Error', 'Failed to get answer. Please try again.');
    }
  };

  return (
    <View style={styles.container}>
      <Text>Ask a question (text-based)</Text>
      <Button title="Ask Question" onPress={handleAskQuestion} />

      <Modal
        visible={showAdModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowAdModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <RewardedAdRefill
              onRefillComplete={() => setShowAdModal(false)}
              creditsToGrant={5}
            />
          </View>
        </View>
      </Modal>
    </View>
  );
}

// ============================================================================
// EXAMPLE 2: Checking limits before navigation (Create Podcast)
// ============================================================================

export function CreatePodcastExample({ navigation }: any) {
  const { checkFeatureUsage, incrementUsage } = useUsageTracking();

  const handleCreatePodcast = async () => {
    // Check if user can create podcast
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

    // Increment usage
    const allowed = await incrementUsage('podcast');
    if (!allowed) {
      Alert.alert('Limit Reached', 'Unable to create podcast. Please try again later.');
      return;
    }

    // Navigate to podcast creation flow
    navigation.navigate('PodcastCreator');
  };

  return (
    <View style={styles.container}>
      <Button title="Create Podcast" onPress={handleCreatePodcast} />
    </View>
  );
}

// ============================================================================
// EXAMPLE 3: Showing remaining quota in UI
// ============================================================================

export function QuotaDisplayExample() {
  const { usage, checkFeatureUsage } = useUsageTracking();

  if (!usage) {
    return <Text>Loading...</Text>;
  }

  const textAskCheck = checkFeatureUsage('text_ask');
  const podcastCheck = checkFeatureUsage('podcast');

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Your Usage This Month</Text>

      <View style={styles.quotaItem}>
        <Text>Questions Remaining:</Text>
        <Text style={styles.quotaValue}>
          {textAskCheck.remaining} / {textAskCheck.limit}
        </Text>
      </View>

      <View style={styles.quotaItem}>
        <Text>Podcasts Remaining:</Text>
        <Text style={styles.quotaValue}>
          {podcastCheck.remaining} / {podcastCheck.limit}
        </Text>
      </View>

      <View style={styles.quotaItem}>
        <Text>Ad Impressions:</Text>
        <Text style={styles.quotaValue}>{usage.adImpressions}</Text>
      </View>
    </View>
  );
}

// ============================================================================
// EXAMPLE 4: Conditional rendering based on tier
// ============================================================================

export function TierConditionalExample() {
  const { usage } = useUsageTracking();

  if (!usage) return null;

  const isPro = usage.tier === 'pro';

  return (
    <View style={styles.container}>
      {isPro ? (
        <>
          <Text style={styles.proTitle}>🌟 Pro User</Text>
          <Text>Unlimited access to all features!</Text>
        </>
      ) : (
        <>
          <Text style={styles.freeTitle}>Free User</Text>
          <Text>Upgrade to Pro for unlimited access</Text>
          <Button title="Upgrade to Pro" onPress={() => {/* Navigate to upgrade */}} />
        </>
      )}
    </View>
  );
}

// ============================================================================
// EXAMPLE 5: Proactive ad refill prompt
// ============================================================================

export function ProactiveAdPromptExample() {
  const { checkFeatureUsage } = useUsageTracking();
  const [showAdModal, setShowAdModal] = useState(false);

  const textAskCheck = checkFeatureUsage('text_ask');
  const isRunningLow = textAskCheck.remaining < 10 && textAskCheck.remaining > 0;

  return (
    <View style={styles.container}>
      {isRunningLow && (
        <View style={styles.warningBox}>
          <Text style={styles.warningText}>
            ⚠️ Only {textAskCheck.remaining} questions remaining!
          </Text>
          <Button
            title="Watch Ad for 5 More"
            onPress={() => setShowAdModal(true)}
          />
        </View>
      )}

      <Modal visible={showAdModal} onRequestClose={() => setShowAdModal(false)}>
        <RewardedAdRefill
          onRefillComplete={() => setShowAdModal(false)}
          creditsToGrant={5}
        />
      </Modal>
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
    marginBottom: 16,
  },
  quotaItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5E5',
  },
  quotaValue: {
    fontWeight: '600',
    color: '#007AFF',
  },
  proTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#34C759',
  },
  freeTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#666',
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
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    width: '90%',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
  },
});
