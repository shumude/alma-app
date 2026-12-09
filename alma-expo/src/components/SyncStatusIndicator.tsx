import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { SyncStatus } from '../types';
import { theme } from '../styles/theme';
import { spacing, fontSize } from '../utils/responsive';

interface SyncStatusIndicatorProps {
  status?: SyncStatus;
  onRetry?: () => void;
  size?: 'small' | 'medium';
  showText?: boolean;
}

export const SyncStatusIndicator: React.FC<SyncStatusIndicatorProps> = ({
  status,
  onRetry,
  size = 'small',
  showText = false,
}) => {
  if (!status || status === 'synced') {
    return null; // Don't show indicator for synced content
  }

  const getStatusConfig = () => {
    switch (status) {
      case 'pending':
        return {
          icon: 'cloud-upload-outline' as const,
          color: theme.colors.text.secondary,
          text: 'Pending sync',
          backgroundColor: `${theme.colors.text.secondary}20`,
        };
      case 'syncing':
        return {
          icon: 'cloud-upload' as const,
          color: theme.colors.accent,
          text: 'Syncing...',
          backgroundColor: `${theme.colors.accent}20`,
        };
      case 'failed':
        return {
          icon: 'cloud-offline' as const,
          color: theme.colors.error,
          text: 'Sync failed',
          backgroundColor: `${theme.colors.error}20`,
        };
      default:
        return null;
    }
  };

  const config = getStatusConfig();
  if (!config) return null;

  const iconSize = size === 'small' ? 16 : 20;
  const isRetryable = status === 'failed' && onRetry;

  const Wrapper = isRetryable ? TouchableOpacity : View;

  return (
    <Animated.View entering={FadeIn} exiting={FadeOut}>
      <Wrapper
        style={[
          styles.container,
          size === 'small' ? styles.small : styles.medium,
          { backgroundColor: config.backgroundColor },
          isRetryable && styles.retryable,
        ]}
        onPress={isRetryable ? onRetry : undefined}
        disabled={!isRetryable}
      >
        <Ionicons 
          name={config.icon} 
          size={iconSize} 
          color={config.color} 
        />
        {showText && (
          <Text style={[styles.text, { color: config.color }]}>
            {config.text}
            {isRetryable && ' - Tap to retry'}
          </Text>
        )}
      </Wrapper>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: theme.borderRadius.full,
    paddingHorizontal: spacing(8),
    paddingVertical: spacing(4),
  },
  small: {
    paddingHorizontal: spacing(6),
    paddingVertical: spacing(3),
  },
  medium: {
    paddingHorizontal: spacing(10),
    paddingVertical: spacing(6),
  },
  retryable: {
    opacity: 0.8,
  },
  text: {
    fontSize: fontSize(12),
    fontWeight: theme.typography.fontWeight.medium,
    marginLeft: spacing(4),
  },
});