import React, { useEffect, useRef, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';

interface AlmaInlineNoticeProps {
  visible: boolean;
  message: string;
  accentColor?: string;
  topOffset?: number;
  onHidden?: () => void;
}

const DEFAULT_ACCENT = '#98DDE4';

const hexToRgba = (hex: string, alpha: number): string => {
  let sanitized = hex.replace('#', '');

  if (![3, 6].includes(sanitized.length)) {
    sanitized = DEFAULT_ACCENT.replace('#', '');
  }

  if (sanitized.length === 3) {
    sanitized = sanitized
      .split('')
      .map((char) => char + char)
      .join('');
  }

  const intVal = parseInt(sanitized, 16);
  const r = (intVal >> 16) & 255;
  const g = (intVal >> 8) & 255;
  const b = intVal & 255;

  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export function AlmaInlineNotice({
  visible,
  message,
  accentColor = DEFAULT_ACCENT,
  topOffset = 60,
  onHidden,
}: AlmaInlineNoticeProps) {
  const [shouldRender, setShouldRender] = useState(visible);
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(-6)).current;

  useEffect(() => {
    if (visible) {
      setShouldRender(true);
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 1,
          duration: 180,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: 0,
          duration: 200,
          useNativeDriver: true,
        }),
      ]).start();
    } else if (shouldRender) {
      Animated.parallel([
        Animated.timing(opacity, {
          toValue: 0,
          duration: 150,
          useNativeDriver: true,
        }),
        Animated.timing(translateY, {
          toValue: -6,
          duration: 150,
          useNativeDriver: true,
        }),
      ]).start(({ finished }) => {
        if (finished) {
          setShouldRender(false);
          onHidden?.();
        }
      });
    }
  }, [visible, shouldRender, opacity, translateY, onHidden]);

  useEffect(() => {
    return () => {
      opacity.stopAnimation();
      translateY.stopAnimation();
    };
  }, [opacity, translateY]);

  if (!shouldRender) return null;

  const backgroundColor = 'rgba(128, 128, 128, 0.25)';
  const borderColor = hexToRgba(accentColor, 0.36);

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.container,
        {
          top: topOffset,
          borderColor,
          shadowColor: accentColor,
        },
        {
          opacity,
          transform: [{ translateY }],
        },
      ]}
    >
      <BlurView intensity={8} tint="dark" style={styles.blurBase} />
      <BlurView intensity={6} tint="dark" style={styles.blurContainer}>
        <View style={[styles.dot, { backgroundColor: accentColor }]} />
        <Text style={styles.message}>{message}</Text>
      </BlurView>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    alignSelf: 'center',
    borderRadius: 20,
    borderWidth: 1,
    maxWidth: '88%',
    zIndex: 100,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 12,
    elevation: 4,
    overflow: 'hidden',
  },
  blurBase: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    borderRadius: 20,
  },
  blurContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  message: {
    color: 'rgba(255, 255, 255, 0.85)',
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
    letterSpacing: 0.3,
    flexShrink: 1,
  },
});

export default AlmaInlineNotice;
