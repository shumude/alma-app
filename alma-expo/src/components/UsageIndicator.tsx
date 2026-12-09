import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useUsageTracking } from '../contexts/UsageTrackingContext';
import { FeatureType } from '../types/usage';

interface UsageIndicatorProps {
  feature: FeatureType;
  onRefillPress?: () => void;
  showRefillButton?: boolean;
}

const FEATURE_LABELS: Record<FeatureType, string> = {
  photo_source: 'Photo Sources',
  podcast: 'Podcasts',
  text_ask: 'Questions',
  photo_ask: 'Photo Questions',
  youtube: 'YouTube Videos',
};

export const UsageIndicator: React.FC<UsageIndicatorProps> = ({
  feature,
  onRefillPress,
  showRefillButton = true,
}) => {
  const { checkFeatureUsage, usage } = useUsageTracking();

  if (!usage) {
    return null;
  }

  const usageCheck = checkFeatureUsage(feature);
  const percentage = (usageCheck.remaining / usageCheck.limit) * 100;

  const getProgressColor = () => {
    if (percentage > 50) return '#34C759';
    if (percentage > 20) return '#FF9500';
    return '#FF3B30';
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.label}>{FEATURE_LABELS[feature]}</Text>
        <Text style={styles.count}>
          {usageCheck.remaining} / {usageCheck.limit}
        </Text>
      </View>

      <View style={styles.progressBar}>
        <View
          style={[
            styles.progressFill,
            {
              width: `${percentage}%`,
              backgroundColor: getProgressColor(),
            },
          ]}
        />
      </View>

      {usageCheck.needsRefill && showRefillButton && onRefillPress && (
        <TouchableOpacity style={styles.refillButton} onPress={onRefillPress}>
          <Text style={styles.refillButtonText}>Get More Credits</Text>
        </TouchableOpacity>
      )}

      {usageCheck.needsRefill && !showRefillButton && (
        <Text style={styles.limitText}>Limit reached for this month</Text>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    marginBottom: 16,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  label: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  count: {
    fontSize: 14,
    color: '#666',
  },
  progressBar: {
    height: 8,
    backgroundColor: '#E5E5E5',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
  },
  refillButton: {
    marginTop: 8,
    backgroundColor: '#007AFF',
    borderRadius: 6,
    padding: 8,
    alignItems: 'center',
  },
  refillButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  limitText: {
    marginTop: 8,
    fontSize: 12,
    color: '#FF3B30',
    textAlign: 'center',
  },
});
