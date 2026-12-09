import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  interpolate,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { theme } from '../styles/theme';

interface SoundwaveVisualizerProps {
  isRecording: boolean;
  audioLevel?: number; // Real-time audio level (0-1)
  width?: number;
  height?: number;
  barCount?: number;
}

export const SoundwaveVisualizer: React.FC<SoundwaveVisualizerProps> = ({
  isRecording,
  audioLevel = 0,
  width = 120,
  height = 40,
  barCount = 5,
}) => {
  // Create shared values for each bar
  const barHeights = Array.from({ length: barCount }, () => useSharedValue(0.15));

  // Update bars based on real-time audio level
  useEffect(() => {
    if (isRecording && audioLevel > 0) {
      // Real-time audio visualization
      barHeights.forEach((barHeight, index) => {
        const position = index / (barCount - 1); // 0 to 1
        const centerDistance = Math.abs(position - 0.5) * 2; // 0 at center, 1 at edges
        
        // Create wave-like pattern with center emphasis
        const wavePattern = Math.sin(position * Math.PI) * 0.8 + 0.2;
        
        // Add slight random variation for organic feel
        const randomVariation = 0.85 + Math.random() * 0.3;
        
        // Calculate target amplitude based on real audio level
        const targetAmplitude = audioLevel * wavePattern * randomVariation;
        
        // Smooth animation to target
        barHeight.value = withTiming(Math.max(0.15, targetAmplitude), { 
          duration: 60 // Smooth response
        });
      });
    } else if (!isRecording) {
      // Idle state - subtle animation
      barHeights.forEach((barHeight, index) => {
        const position = index / (barCount - 1);
        const waveIdle = Math.sin(position * Math.PI) * 0.1 + 0.15;
        barHeight.value = withTiming(waveIdle, { duration: 500 });
      });
    } else {
      // Recording but no audio - minimal wave
      barHeights.forEach((barHeight, index) => {
        const position = index / (barCount - 1);
        const minWave = Math.sin(position * Math.PI) * 0.15 + 0.15;
        barHeight.value = withTiming(minWave, { duration: 100 });
      });
    }
  }, [isRecording, audioLevel, barCount]);

  const barWidth = width / barCount - 1; // Smaller gaps

  return (
    <View style={[styles.container, { width, height }]}>
      {/* Subtle background glow */}
      <View style={styles.glowContainer}>
        <LinearGradient
          colors={['transparent', 'rgba(255, 82, 82, 0.1)', 'transparent']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.backgroundGlow}
        />
      </View>
      
      {/* Bars container */}
      <View style={styles.barsContainer}>
        {barHeights.map((barHeight, index) => {
          const animatedStyle = useAnimatedStyle(() => {
            const animatedHeight = interpolate(
              barHeight.value,
              [0, 1],
              [3, height] // Min height 3px
            );

            // Dynamic opacity based on height
            const opacity = interpolate(
              barHeight.value,
              [0, 1],
              [0.4, 1]
            );

            return {
              height: animatedHeight,
              opacity,
            };
          });

          // Calculate gradient position for smooth color flow
          const position = index / (barCount - 1);
          const hue = 340 + position * 20; // Red to pink gradient
          
          return (
            <View
              key={index}
              style={[
                styles.barContainer,
                {
                  width: barWidth,
                },
              ]}
            >
              <Animated.View style={[styles.barWrapper, animatedStyle]}>
                <LinearGradient
                  colors={[
                    `hsla(${hue}, 85%, 65%, 1)`,
                    `hsla(${hue}, 75%, 55%, 0.8)`,
                    `hsla(${hue}, 65%, 45%, 0.6)`,
                  ]}
                  start={{ x: 0, y: 1 }}
                  end={{ x: 0, y: 0 }}
                  style={styles.bar}
                />
              </Animated.View>
            </View>
          );
        })}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 20,
  },
  glowContainer: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    opacity: 0.5,
  },
  backgroundGlow: {
    flex: 1,
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    height: '100%',
    paddingHorizontal: 2,
  },
  barContainer: {
    marginHorizontal: 0.5,
    alignItems: 'center',
    justifyContent: 'flex-end',
    height: '100%',
  },
  barWrapper: {
    width: '100%',
    borderRadius: 10,
    overflow: 'hidden',
  },
  bar: {
    width: '100%',
    height: '100%',
    borderRadius: 10,
  },
});