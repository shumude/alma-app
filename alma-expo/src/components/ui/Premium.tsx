import React, { useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ViewStyle,
  TextStyle,
  Dimensions,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
  withRepeat,
  withSequence,
  FadeIn,
  FadeOut,
  interpolate,
  Extrapolate,
} from 'react-native-reanimated';
import { theme } from '../../styles/theme';
import { spacing, fontSize, moderateScale } from '../../utils/responsive';

const { width: screenWidth } = Dimensions.get('window');

interface GlassCardProps {
  children: React.ReactNode;
  style?: ViewStyle;
  intensity?: number;
  onPress?: () => void;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  style,
  intensity = 20,
  onPress,
}) => {
  const scale = useSharedValue(1);
  const opacity = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  const handlePressIn = () => {
    scale.value = withSpring(0.98, theme.animation.easing.smooth);
    opacity.value = withTiming(0.9, { duration: theme.animation.duration.instant });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, theme.animation.easing.bounce);
    opacity.value = withTiming(1, { duration: theme.animation.duration.fast });
  };

  const content = (
    <Animated.View style={[styles.glassCard, style, animatedStyle]}>
      <BlurView intensity={intensity} tint="dark" style={styles.blurView}>
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.05)', 'rgba(0, 0, 0, 0.1)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.glassGradient}
        >
          <View style={styles.glassContent}>{children}</View>
        </LinearGradient>
      </BlurView>
    </Animated.View>
  );

  if (onPress) {
    return (
      <TouchableOpacity
        activeOpacity={1}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={onPress}
      >
        {content}
      </TouchableOpacity>
    );
  }

  return content;
};

interface GradientButtonProps {
  title: string;
  onPress: () => void;
  style?: ViewStyle;
  textStyle?: TextStyle;
  colors?: string[];
  icon?: React.ReactNode;
  disabled?: boolean;
}

export const GradientButton: React.FC<GradientButtonProps> = ({
  title,
  onPress,
  style,
  textStyle,
  colors = theme.gradients.primary,
  icon,
  disabled = false,
}) => {
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (!disabled) {
      scale.value = withSpring(0.95, theme.animation.easing.smooth);
    }
  };

  const handlePressOut = () => {
    if (!disabled) {
      scale.value = withSpring(1, theme.animation.easing.bounce);
    }
  };

  return (
    <TouchableOpacity
      activeOpacity={1}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      onPress={onPress}
      disabled={disabled}
    >
      <Animated.View style={[styles.gradientButton, style, animatedStyle]}>
        <LinearGradient
          colors={disabled ? ['#444', '#666'] : colors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.gradient}
        >
          {icon && <View style={styles.buttonIcon}>{icon}</View>}
          <Text style={[styles.buttonText, textStyle]}>{title}</Text>
        </LinearGradient>
      </Animated.View>
    </TouchableOpacity>
  );
};

interface FloatingOrbProps {
  size?: number;
  color?: string;
  style?: ViewStyle;
}

export const FloatingOrb: React.FC<FloatingOrbProps> = ({
  size = 80,
  color = theme.colors.accent,
  style,
}) => {
  const translateY = useSharedValue(0);
  const scale = useSharedValue(1);
  const opacity = useSharedValue(0.7);

  useEffect(() => {
    translateY.value = withRepeat(
      withSequence(
        withTiming(-10, { duration: 2000 }),
        withTiming(10, { duration: 2000 })
      ),
      -1,
      true
    );

    scale.value = withRepeat(
      withSequence(
        withTiming(1.1, { duration: 1500 }),
        withTiming(1, { duration: 1500 })
      ),
      -1
    );

    opacity.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1000 }),
        withTiming(0.5, { duration: 1000 })
      ),
      -1
    );
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: translateY.value },
      { scale: scale.value },
    ],
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        styles.orb,
        {
          width: size,
          height: size,
          backgroundColor: color,
        },
        style,
        animatedStyle,
      ]}
    />
  );
};

interface PremiumHeaderProps {
  title: string;
  subtitle?: string;
  style?: ViewStyle;
}

export const PremiumHeader: React.FC<PremiumHeaderProps> = ({
  title,
  subtitle,
  style,
}) => {
  return (
    <View style={[styles.premiumHeader, style]}>
      <Animated.View entering={FadeIn.delay(100).duration(600)}>
        <Text style={styles.headerTitle}>{title}</Text>
        {subtitle && (
          <Animated.Text 
            entering={FadeIn.delay(200).duration(600)}
            style={styles.headerSubtitle}
          >
            {subtitle}
          </Animated.Text>
        )}
      </Animated.View>
    </View>
  );
};

interface AnimatedCardProps {
  children: React.ReactNode;
  delay?: number;
  style?: ViewStyle;
  onPress?: () => void;
}

export const AnimatedCard: React.FC<AnimatedCardProps> = ({
  children,
  delay = 0,
  style,
  onPress,
}) => {
  const scale = useSharedValue(0.9);
  const opacity = useSharedValue(0);

  useEffect(() => {
    scale.value = withSpring(1, {
      ...theme.animation.easing.bounce,
      delay,
    });
    opacity.value = withTiming(1, {
      duration: theme.animation.duration.normal,
      delay,
    });
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
    opacity: opacity.value,
  }));

  return (
    <Animated.View style={[animatedStyle, style]}>
      <GlassCard onPress={onPress}>{children}</GlassCard>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  glassCard: {
    borderRadius: theme.borderRadius.xl,
    overflow: 'hidden',
  },
  blurView: {
    borderRadius: theme.borderRadius.xl,
    overflow: 'hidden',
  },
  glassGradient: {
    borderRadius: theme.borderRadius.xl,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    backgroundColor: 'rgba(20, 20, 20, 0.4)',
  },
  glassContent: {
    padding: spacing(20),
  },
  gradientButton: {
    borderRadius: theme.borderRadius.full,
    overflow: 'hidden',
    position: 'relative',
  },
  gradient: {
    paddingVertical: spacing(16),
    paddingHorizontal: spacing(32),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: fontSize(16),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.inverse,
  },
  buttonIcon: {
    marginRight: spacing(8),
  },
  orb: {
    borderRadius: 999,
    position: 'absolute',
  },
  premiumHeader: {
    paddingHorizontal: spacing(24),
    paddingTop: spacing(20),
    paddingBottom: spacing(24),
  },
  headerTitle: {
    fontSize: fontSize(32),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
  },
  headerSubtitle: {
    fontSize: fontSize(16),
    color: theme.colors.text.secondary,
    marginTop: spacing(4),
  },
});