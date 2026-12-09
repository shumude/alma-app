import React from 'react';
import { Platform, StyleSheet, TouchableOpacity, ViewStyle } from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';

type HitSlop = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

type GlassButtonProps = {
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  size?: number;
  style?: ViewStyle;
  hitSlop?: HitSlop;
  accessibilityLabel?: string;
};

export const GlassButton: React.FC<GlassButtonProps> = ({
  onPress,
  icon = 'close',
  size = 22,
  style,
  hitSlop = { top: 10, bottom: 10, left: 10, right: 10 },
  accessibilityLabel = 'Close',
}) => {
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      activeOpacity={0.8}
    >
      <BlurView
        tint={Platform.OS === 'ios' ? 'systemChromeMaterial' : 'default'}
        intensity={50}
        style={[styles.circle, style]}
      >
        <Ionicons name={icon} size={size} color="#FFFFFF" />
      </BlurView>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  circle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    backgroundColor: Platform.select({
      ios: 'transparent',
      default: 'rgba(255, 255, 255, 0.08)',
    }),
  },
});

export default GlassButton;
