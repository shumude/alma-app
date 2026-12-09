import React, { useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { spacing } from '../utils/responsive';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
  interpolate,
  runOnJS,
} from 'react-native-reanimated';
import {
  Gesture,
  GestureDetector,
  GestureHandlerRootView,
} from 'react-native-gesture-handler';
import TrackPlayer, {
  useProgress,
  usePlaybackState,
  useActiveTrack,
  State,
} from 'react-native-track-player';

const { width: screenWidth } = Dimensions.get('window');

interface MiniPlayerProps {
  title?: string;
  onClose?: () => void;
  style?: any;
}

const PROGRESS_HEIGHT = 4;

export default function MiniPlayer({ title = "AI-Generated Podcast", onClose, style }: MiniPlayerProps) {
  // Track Player hooks - much cleaner than our custom wrapper
  const progress = useProgress(200); // Update every 200ms for smooth progress
  const playbackState = usePlaybackState();
  const activeTrack = useActiveTrack();

  // Animation values
  const slideAnim = useSharedValue(100);
  const playButtonScale = useSharedValue(1);
  const progressBarWidth = useSharedValue(0);

  // Derived state - much simpler with Track Player
  const isLoaded = Boolean(activeTrack);
  const isPlaying = playbackState.state === State.Playing;
  const isBuffering = playbackState.state === State.Buffering || playbackState.state === State.Loading;
  const isLoading = playbackState.state === State.Loading;

  // Progress calculations
  const progressPercentage = useMemo(() => {
    if (!progress.duration || progress.duration === 0) return 0;
    return Math.min(Math.max((progress.position / progress.duration) * 100, 0), 100);
  }, [progress.position, progress.duration]);

  // Removed excessive progress logging

  const bufferedPercentage = useMemo(() => {
    if (!progress.duration || progress.duration === 0) return 0;
    return Math.min(Math.max((progress.buffered / progress.duration) * 100, 0), 100);
  }, [progress.buffered, progress.duration]);

  // Time formatting
  const formatTime = useCallback((seconds: number): string => {
    if (!seconds || isNaN(seconds)) return '0:00';
    const mins = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  }, []);

  // No entrance animation - set to 0 immediately
  React.useEffect(() => {
    slideAnim.value = 0;
  }, []);

  // Audio controls
  const handlePlayPause = useCallback(async () => {
    try {
      playButtonScale.value = withSpring(0.9, { duration: 100 }, () => {
        playButtonScale.value = withSpring(1);
      });

      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      if (isPlaying) {
        await TrackPlayer.pause();
      } else {
        await TrackPlayer.play();
      }
    } catch (error) {
      console.error('Play/pause error:', error);
    }
  }, [isPlaying, playButtonScale]);

  // Seekable progress bar gesture
  const progressGesture = Gesture.Pan()
    .onBegin(() => {
      runOnJS(Haptics.impactAsync)(Haptics.ImpactFeedbackStyle.Light);
    })
    .onUpdate((event) => {
      if (!progress.duration || progressBarWidth.value === 0) return;

      // event.x is relative to the progress bar container
      const touchProgress = Math.max(0, Math.min(1, event.x / progressBarWidth.value));
      const seekTime = touchProgress * progress.duration;
      runOnJS(TrackPlayer.seekTo)(seekTime);
    })
    .onEnd(() => {
      // No animation needed
    });

  // Progress bar tap gesture for quick seeking
  const progressTap = Gesture.Tap()
    .onStart((event) => {
      if (!progress.duration || progressBarWidth.value === 0) return;

      runOnJS(Haptics.impactAsync)(Haptics.ImpactFeedbackStyle.Light);

      // event.x is relative to the progress bar container
      const touchProgress = Math.max(0, Math.min(1, event.x / progressBarWidth.value));
      const seekTime = touchProgress * progress.duration;
      runOnJS(TrackPlayer.seekTo)(seekTime);
    });

  // Animated styles
  const containerStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: slideAnim.value }],
  }));

  const playButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: playButtonScale.value }],
  }));

  // Don't render if no track is loaded
  if (!isLoaded) {
    return null;
  }

  return (
    <GestureHandlerRootView>
      <Animated.View style={[styles.shell, style, containerStyle]}>
        {/* Gradient border wrapper */}
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.25)', 'rgba(255, 255, 255, 0.08)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.gradientBorder}
        >
          {/* Plain black container */}
          <View style={styles.container}>
          {/* Hide button */}
          {onClose && (
            <TouchableOpacity
              accessibilityLabel="Hide player"
              onPress={() => {
                try { TrackPlayer.pause(); } catch {}
                onClose?.();
              }}
              style={styles.hideButton}
              activeOpacity={0.7}
            >
              <Ionicons name="chevron-down" size={16} color="#98DDE4" />
            </TouchableOpacity>
          )}
          {/* Title row */}
          {title && (
            <View style={styles.titleRow}>
              <Text style={styles.titleText} numberOfLines={1}>
                {title}
              </Text>
            </View>
          )}

          {/* Main content - Simplified layout */}
          <View style={styles.singleRowContainer}>
            {/* Compact Play/Pause button */}
            <Animated.View style={playButtonStyle}>
              <TouchableOpacity
                style={styles.compactPlayButton}
                onPress={handlePlayPause}
                activeOpacity={0.8}
              >
                {isLoading || isBuffering ? (
                  <Animated.View style={styles.loadingSpinner}>
                    <Ionicons name="refresh" size={20} color="#98DDE4" />
                  </Animated.View>
                ) : (
                  <Ionicons
                    name={isPlaying ? 'pause' : 'play'}
                    size={20}
                    color="#98DDE4"
                    style={!isPlaying ? { marginLeft: 2 } : {}}
                  />
                )}
              </TouchableOpacity>
            </Animated.View>

            {/* Progress bar - takes up most space */}
            <GestureDetector gesture={Gesture.Exclusive(progressGesture, progressTap)}>
              <View
                style={styles.flexProgressBar}
                onLayout={(event) => {
                  progressBarWidth.value = event.nativeEvent.layout.width;
                }}
              >
                {/* Background track */}
                <View style={styles.progressTrack}>
                  {/* Buffered progress */}
                  <View
                    style={[
                      styles.bufferedFill,
                      { width: `${bufferedPercentage}%` }
                    ]}
                  />
                  {/* Play progress */}
                  <View style={[styles.progressFill, { width: `${progressPercentage}%` }]} />
                </View>
              </View>
            </GestureDetector>

            {/* Compact time display */}
            <Text style={styles.compactTime}>
              {formatTime(progress.position)} / {formatTime(progress.duration)}
            </Text>
          </View>

          {/* Very light fog overlay - on top */}
          <View style={styles.fogOverlay} pointerEvents="none" />
          </View>
        </LinearGradient>
      </Animated.View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  shell: {
    position: 'relative',
    width: Math.min(screenWidth * 0.82, screenWidth - spacing(36)),
    alignSelf: 'center',
    marginHorizontal: 0,
    marginVertical: 0,
    zIndex: 0,
    // Lighter white shadow
    shadowColor: '#fff',
    shadowOffset: { width: 0, height: -1 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
  },
  gradientBorder: {
    borderRadius: 18,
    padding: 1,
    zIndex: 1,
    overflow: 'hidden',
  },
  container: {
    position: 'relative',
    borderRadius: 17,
    overflow: 'hidden',
    backgroundColor: '#000000',
  },
  hideButton: {
    position: 'absolute',
    right: 8,
    top: 8,
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
    backgroundColor: 'rgba(255,255,255,0.08)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 5,
  },
  fogOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.06)', // Light fog
    zIndex: 10,
  },
  titleRow: {
    paddingTop: 12,
    paddingHorizontal: 12,
    paddingBottom: 6,
  },
  titleText: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
    letterSpacing: 0.2,
  },
  singleRowContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingBottom: 12,
    paddingTop: 0,
    gap: 12,
  },
  compactPlayButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.08)', // Lighter fill embedded in glass
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)', // Thin white stroke
    alignItems: 'center',
    justifyContent: 'center',
  },
  flexProgressBar: {
    flex: 1,
    height: 20,
    justifyContent: 'center',
  },
  compactTime: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.82)', // Legible on varied backdrops
    fontWeight: '500',
    minWidth: 80,
    textAlign: 'right',
    textShadowColor: 'rgba(0, 0, 0, 0.25)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 0,
  },
  progressTrack: {
    height: PROGRESS_HEIGHT,
    backgroundColor: 'rgba(255, 255, 255, 0.14)', // Very low contrast - etched into glass
    borderRadius: PROGRESS_HEIGHT / 2,
    position: 'relative',
    overflow: 'hidden',
    // Optional: inset highlight for milled effect
    shadowColor: '#fff',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 0,
  },
  bufferedFill: {
    position: 'absolute',
    height: PROGRESS_HEIGHT,
    backgroundColor: 'rgba(255, 255, 255, 0.26)', // Subtle buffered indicator
    borderRadius: PROGRESS_HEIGHT / 2,
  },
  progressFill: {
    height: PROGRESS_HEIGHT,
    borderRadius: PROGRESS_HEIGHT / 2,
    minWidth: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.62)', // Solid white - etched, not painted
  },
  loadingSpinner: {
    // Add rotation animation if needed
  },
  topHairline: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    height: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderTopLeftRadius: 17,
    borderTopRightRadius: 17,
  },
  outerTopLip: {
    position: 'absolute',
    left: 1,
    right: 1,
    top: 0,
    height: 6,
    borderTopLeftRadius: 17,
    borderTopRightRadius: 17,
    zIndex: 2,
  },
  outerBottomShadow: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: -8,
    height: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    borderBottomLeftRadius: 18,
    borderBottomRightRadius: 18,
    zIndex: 0,
  },
});
