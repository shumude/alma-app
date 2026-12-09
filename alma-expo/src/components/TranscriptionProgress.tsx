import React, { useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Platform,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
  withSpring,
  interpolate,
  Easing,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTranscription } from '../contexts/TranscriptionContext';
import { transcriptionManager } from '../services/transcriptionManager';
import { theme } from '../styles/theme';
import { spacing, fontSize } from '../utils/responsive';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

// Helper function to adjust color brightness
function adjustColorBrightness(hex: string, factor: number): string {
  // Handle both rgb and hex formats
  if (hex.startsWith('rgb')) {
    // For rgb/rgba colors, we'll just return a lighter version
    return hex.replace('rgb', 'rgba').replace(')', ', 0.8)');
  }

  // Parse hex color
  const hex_color = hex.replace('#', '');
  const r = Math.min(255, Math.round(parseInt(hex_color.substring(0, 2), 16) * factor));
  const g = Math.min(255, Math.round(parseInt(hex_color.substring(2, 4), 16) * factor));
  const b = Math.min(255, Math.round(parseInt(hex_color.substring(4, 6), 16) * factor));

  return `rgb(${r}, ${g}, ${b})`;
}

export function TranscriptionProgress() {
  const insets = useSafeAreaInsets();
  const {
    isTranscribing,
    progress,
    status,
    message,
    fileName,
    cancelTranscription,
  } = useTranscription();

  const translateY = useSharedValue(-100);
  const progressWidth = useSharedValue(0);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (isTranscribing) {
      // Slide down and fade in
      translateY.value = withTiming(0, { duration: 300 });
      opacity.value = withTiming(1, { duration: 300 });
    } else {
      // Slide up and fade out
      translateY.value = withTiming(-100, { duration: 300 });
      opacity.value = withTiming(0, { duration: 300 });
    }
  }, [isTranscribing]);

  useEffect(() => {
    progressWidth.value = withTiming(progress, {
      duration: 300,
      easing: Easing.inOut(Easing.ease),
    });
  }, [progress]);

  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  const progressBarStyle = useAnimatedStyle(() => ({
    width: `${progressWidth.value * 100}%`,
  }));

  const handleCancel = () => {
    transcriptionManager.cancelTranscription();
    cancelTranscription();
  };

  if (!isTranscribing) {
    return null;
  }

  const getStatusIcon = () => {
    switch (status) {
      case 'downloading':
        return 'cloud-download-outline';
      case 'transcribing':
        return 'mic-outline';
      case 'complete':
        return 'checkmark-circle-outline';
      case 'failed':
        return 'alert-circle-outline';
      default:
        return 'hourglass-outline';
    }
  };

  const getStatusColor = () => {
    switch (status) {
      case 'complete':
        return theme.colors.success;
      case 'failed':
        return theme.colors.error;
      default:
        return theme.colors.primary;
    }
  };

  return (
    <Animated.View
      style={[
        styles.container,
        containerStyle,
      ]}
    >
      <BlurView intensity={8} tint="dark" style={styles.blurBase} />
      <BlurView intensity={6} tint="dark" style={styles.glassMiddle} />

      <LinearGradient
        colors={[
          'rgba(255, 255, 255, 0.03)',
          'rgba(255, 255, 255, 0.01)',
          'transparent',
        ]}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.gradientOverlay}
      >
        <View style={[styles.content, { paddingTop: insets.top + spacing(8) }]}>
          <View style={styles.header}>
            <View style={styles.iconContainer}>
              <Ionicons
                name={getStatusIcon()}
                size={20}
                color={getStatusColor()}
              />
            </View>
            <View style={styles.textContainer}>
              <Text style={styles.title} numberOfLines={1}>
                Transcribing Audio
              </Text>
              <Text style={styles.message} numberOfLines={1}>
                {message}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.cancelButton}
              onPress={handleCancel}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons
                name="close-circle"
                size={24}
                color={theme.colors.text.secondary}
              />
            </TouchableOpacity>
          </View>

          <View style={styles.progressContainer}>
            <View style={styles.progressBackground}>
              {/* Progress bar with gradient and glow */}
              <Animated.View
                style={[
                  styles.progressBar,
                  progressBarStyle,
                ]}
              >
                <LinearGradient
                  colors={[
                    getStatusColor(),
                    adjustColorBrightness(getStatusColor(), 1.2),
                  ]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.progressGradient}
                />
              </Animated.View>
            </View>
            <Text style={styles.percentageText}>
              {Math.round(progress * 100)}%
            </Text>
          </View>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    overflow: 'hidden',
    zIndex: 1000,
  },
  blurBase: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
  },
  glassMiddle: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  gradientOverlay: {
    paddingHorizontal: spacing(16),
    paddingBottom: spacing(12),
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    elevation: 4,
  },
  content: {
    paddingHorizontal: 0,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing(12),
  },
  iconContainer: {
    marginRight: spacing(12),
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 14,
    backgroundColor: 'transparent',
  },
  textContainer: {
    flex: 1,
    marginRight: spacing(12),
  },
  title: {
    fontSize: fontSize(14),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.primary,
    marginBottom: spacing(2),
  },
  message: {
    fontSize: fontSize(12),
    color: theme.colors.text.secondary,
  },
  cancelButton: {
    padding: spacing(6),
    borderRadius: 12,
    backgroundColor: 'transparent',
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(10),
  },
  progressBackground: {
    flex: 1,
    height: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 4,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  progressBar: {
    height: '100%',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressGradient: {
    flex: 1,
    borderRadius: 4,
  },
  percentageText: {
    fontSize: fontSize(12),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.accent,
    minWidth: 45,
    textAlign: 'right',
  },
});