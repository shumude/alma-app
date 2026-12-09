import React from 'react';
import { TouchableOpacity, StyleSheet, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LiquidGlassView } from '@callstack/liquid-glass';

type HitSlop = {
  top: number;
  bottom: number;
  left: number;
  right: number;
};

type LiquidGlassCloseButtonProps = {
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  size?: number;
  style?: ViewStyle;
  hitSlop?: HitSlop;
  accessibilityLabel?: string;
};

/**
 * LiquidGlassCloseButton - iOS 26 Liquid Glass button component
 *
 * Uses true iOS 26 UIGlassEffect (native)
 * Only works on iOS 26+
 */
export const LiquidGlassCloseButton: React.FC<LiquidGlassCloseButtonProps> = ({
  onPress,
  icon = 'chevron-back',
  size = 28,
  style,
  hitSlop = { top: 10, bottom: 10, left: 10, right: 10 },
  accessibilityLabel = 'Back',
}) => {
  return (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={hitSlop}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      activeOpacity={1}
    >
      <LiquidGlassView
        style={[styles.circle, style]}
        effect="regular"
        colorScheme="dark"
        interactive={true}
      >
        <Ionicons name={icon} size={size} color="#FFFFFF" style={{ marginLeft: 0 }} />
      </LiquidGlassView>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  circle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
});

export default LiquidGlassCloseButton;
