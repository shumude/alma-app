import React from 'react';
import { TouchableOpacity, StyleSheet, ViewStyle, Platform } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { isIOS26OrHigher } from '../utils/platformVersion';
import { LiquidGlassCloseButton } from './LiquidGlassCloseButton';

type BackButtonProps = {
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  size?: number;
  style?: ViewStyle;
  hitSlop?: { top: number; bottom: number; left: number; right: number };
  accessibilityLabel?: string;
};

/**
 * BackButton - Renders appropriate back button based on iOS version
 * - iOS 26+: Uses LiquidGlassCloseButton for glassmorphic effect
 * - iOS <26: Uses plain TouchableOpacity button with semi-transparent background
 */
export const BackButton: React.FC<BackButtonProps> = ({
  onPress,
  icon = 'chevron-back',
  size = 28,
  style,
  hitSlop = { top: 10, bottom: 10, left: 10, right: 10 },
  accessibilityLabel = 'Back',
}) => {
  // Use LiquidGlass on iOS 26+
  if (Platform.OS === 'ios' && isIOS26OrHigher()) {
    return (
      <LiquidGlassCloseButton
        onPress={onPress}
        icon={icon}
        size={size}
        style={style}
        hitSlop={hitSlop}
        accessibilityLabel={accessibilityLabel}
      />
    );
  }

  // Fallback for iOS <26 and Android
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      activeOpacity={0.7}
      style={[styles.button, style]}
    >
      <Ionicons name={icon} size={size} color="#FFFFFF" />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
});

export default BackButton;
