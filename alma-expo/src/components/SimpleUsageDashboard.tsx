import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useUsageTracking } from '../contexts/UsageTrackingContext';
import { useRevenueCat } from '../contexts/RevenueCatContext';
import { AlmaSpinner } from './AlmaSpinner';

export const SimpleUsageDashboard: React.FC = () => {
  const { usage, loading } = useUsageTracking();
  const { isPlus } = useRevenueCat();

  if (loading || !usage) {
    return (
      <View style={styles.loadingContainer}>
        <AlmaSpinner size={24} color="#98DDE4" />
      </View>
    );
  }

  if (isPlus) {
    return (
      <View style={styles.container}>
        <View style={styles.plusBadge}>
          <Ionicons name="star" size={16} color="#A9F3FF" />
          <Text style={styles.plusText}>Plus Member - Unlimited Usage</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Credits */}
      <View style={styles.row}>
        <View style={styles.labelContainer}>
          <Ionicons name="wallet-outline" size={16} color="#98DDE4" />
          <Text style={styles.label}>Credits</Text>
        </View>
        <Text style={styles.value}>{usage.credits_balance}</Text>
      </View>

      {/* Photo Sources */}
      <View style={styles.row}>
        <View style={styles.labelContainer}>
          <Ionicons name="camera-outline" size={16} color="#98DDE4" />
          <Text style={styles.label}>Photo Sources</Text>
        </View>
        <Text style={styles.value}>
          {usage.photo_sources_used} / {usage.photo_sources_limit}
        </Text>
      </View>

      {/* Podcasts */}
      <View style={styles.row}>
        <View style={styles.labelContainer}>
          <Ionicons name="headset-outline" size={16} color="#98DDE4" />
          <Text style={styles.label}>Podcasts</Text>
        </View>
        <Text style={styles.value}>
          {usage.podcasts_generated} / {usage.podcasts_limit}
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: 12,
  },
  loadingContainer: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
  },
  labelContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  label: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '500',
  },
  value: {
    fontSize: 14,
    color: '#98DDE4',
    fontWeight: '600',
  },
  plusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(169, 243, 255, 0.15)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(169, 243, 255, 0.3)',
  },
  plusText: {
    fontSize: 14,
    color: '#A9F3FF',
    fontWeight: '600',
  },
});
