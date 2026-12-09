import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  cancelAnimation,
} from 'react-native-reanimated';
import { useAudioPlayer } from '../services/trackPlayerService';

interface AudioPlayerControlsProps {
  audioUri: string;
  isPlaying: boolean;
  onPlayPause: () => void;
}

export default function AudioPlayerControls({
  audioUri,
  isPlaying,
  onPlayPause,
}: AudioPlayerControlsProps) {
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const progressScale = useSharedValue(1);
  const audioPlayer = useAudioPlayer();
  const isMountedRef = useRef(true);

  // Format time in MM:SS format with NaN protection
  const formatTime = (seconds: number) => {
    if (isNaN(seconds) || !isFinite(seconds)) {
      return '0:00';
    }
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Calculate progress percentage with proper guards
  const progressPercentage = duration > 0 && !isNaN(position) && !isNaN(duration)
    ? Math.min(Math.max((position / duration) * 100, 0), 100)
    : 0;

  // Skip forward/backward
  const skipForward = async () => {
    const safePosition = isNaN(position) ? 0 : position;
    const safeDuration = isNaN(duration) ? 0 : duration;
    const newPosition = Math.min(safePosition + 10, safeDuration);
    setPosition(newPosition);
    // TODO: Implement actual seeking in audioPlayerService
  };

  const skipBackward = async () => {
    const safePosition = isNaN(position) ? 0 : position;
    const newPosition = Math.max(safePosition - 10, 0);
    setPosition(newPosition);
    // TODO: Implement actual seeking in audioPlayerService
  };

  // Handle progress bar tap
  const handleProgressTap = (event: any) => {
    if (isDragging || isNaN(duration) || duration <= 0) return;

    const { width } = Dimensions.get('window');
    const progressBarWidth = width - 32 - 16; // Account for padding
    const tapX = event.nativeEvent.locationX;

    if (progressBarWidth > 0 && !isNaN(tapX)) {
      const newPosition = Math.max(0, Math.min((tapX / progressBarWidth) * duration, duration));
      if (!isNaN(newPosition)) {
        setPosition(newPosition);
        // TODO: Implement actual seeking in audioPlayerService
      }
    }
  };

  // Animated styles
  const progressAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: progressScale.value }],
  }));

  useEffect(() => {
    // TODO: Set up listeners for audio player position updates
    // This would depend on the audioPlayerService implementation
  }, [audioUri]);

  // Cleanup animations on unmount
  useEffect(() => {
    return () => {
      isMountedRef.current = false;
      cancelAnimation(progressScale);
    };
  }, []);

  return (
    <View style={styles.container}>
      {/* Main Controls */}
      <View style={styles.mainControls}>
        <TouchableOpacity
          style={styles.skipButton}
          onPress={skipBackward}
          onPressIn={() => {
            if (isMountedRef.current) {
              progressScale.value = withSpring(0.95);
            }
          }}
          onPressOut={() => {
            if (isMountedRef.current) {
              progressScale.value = withSpring(1);
            }
          }}
        >
          <Ionicons name="play-skip-back" size={20} color="#98DDE4" />
          <Text style={styles.skipButtonText}>10s</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.playButton}
          onPress={onPlayPause}
          onPressIn={() => {
            if (isMountedRef.current) {
              progressScale.value = withSpring(0.95);
            }
          }}
          onPressOut={() => {
            if (isMountedRef.current) {
              progressScale.value = withSpring(1);
            }
          }}
        >
          <LinearGradient
            colors={['#98DDE4', '#7DC2C7']}
            style={styles.playButtonGradient}
          >
            <Ionicons
              name={isPlaying ? 'pause' : 'play'}
              size={24}
              color="#FFFFFF"
              style={isPlaying ? {} : { marginLeft: 2 }}
            />
          </LinearGradient>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.skipButton}
          onPress={skipForward}
          onPressIn={() => {
            if (isMountedRef.current) {
              progressScale.value = withSpring(0.95);
            }
          }}
          onPressOut={() => {
            if (isMountedRef.current) {
              progressScale.value = withSpring(1);
            }
          }}
        >
          <Ionicons name="play-skip-forward" size={20} color="#98DDE4" />
          <Text style={styles.skipButtonText}>10s</Text>
        </TouchableOpacity>
      </View>

      {/* Progress Bar */}
      <Animated.View style={[styles.progressContainer, progressAnimatedStyle]}>
        <Text style={styles.timeText}>{formatTime(position)}</Text>

        <TouchableOpacity
          style={styles.progressBar}
          onPress={handleProgressTap}
          activeOpacity={0.8}
        >
          <View style={styles.progressTrack}>
            <LinearGradient
              colors={['#98DDE4', '#7DC2C7']}
              style={[styles.progressFill, { width: `${progressPercentage}%` }]}
            />
            <View style={[styles.progressThumb, { left: `${progressPercentage}%` }]} />
          </View>
        </TouchableOpacity>

        <Text style={styles.timeText}>{formatTime(duration)}</Text>
      </Animated.View>

      {/* Waveform Visualization Placeholder */}
      <View style={styles.waveformContainer}>
        {Array.from({ length: 20 }, (_, i) => (
          <View
            key={i}
            style={[
              styles.waveformBar,
              {
                height: Math.random() * 20 + 10,
                opacity: !isNaN(progressPercentage) && i < (progressPercentage / 5) ? 1 : 0.3,
              },
            ]}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#0a0a0a',
    borderRadius: 12,
    padding: 16,
    marginTop: 16,
  },
  mainControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  skipButton: {
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  skipButtonText: {
    fontSize: 10,
    color: '#666',
    marginTop: 2,
  },
  playButton: {
    marginHorizontal: 20,
  },
  playButtonGradient: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  timeText: {
    fontSize: 12,
    color: '#666',
    width: 40,
    textAlign: 'center',
  },
  progressBar: {
    flex: 1,
    marginHorizontal: 12,
    height: 20,
    justifyContent: 'center',
  },
  progressTrack: {
    height: 4,
    backgroundColor: '#1a1a1a',
    borderRadius: 2,
    position: 'relative',
  },
  progressFill: {
    height: 4,
    borderRadius: 2,
    position: 'absolute',
    top: 0,
    left: 0,
  },
  progressThumb: {
    position: 'absolute',
    top: -4,
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: '#98DDE4',
    marginLeft: -6,
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.5,
    shadowRadius: 4,
    elevation: 4,
  },
  waveformContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    height: 30,
    marginTop: 8,
  },
  waveformBar: {
    width: 3,
    backgroundColor: '#98DDE4',
    borderRadius: 1.5,
  },
});