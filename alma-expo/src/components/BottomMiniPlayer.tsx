import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import { spacing } from '../utils/responsive';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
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

interface BottomMiniPlayerProps {
  podcastTitle?: string;
  onClose?: () => void;
  onCollapse?: () => void;
  onExpand?: () => void;
  style?: any;
  embedded?: boolean;
  collapsed?: boolean;
}

const PROGRESS_HEIGHT = 3;

/**
 * BottomMiniPlayer - Glass-styled player that blends with tab bar
 */
export default function BottomMiniPlayer({ podcastTitle = "AI Podcast", onClose, onCollapse, onExpand, style, embedded = false, collapsed = false }: BottomMiniPlayerProps) {
  // Track Player hooks
  const progress = useProgress(200);
  const playbackState = usePlaybackState();
  const activeTrack = useActiveTrack();

  // Clean podcast title - strip quotes from left and right if they exist
  const cleanTitle = useMemo(() => {
    return podcastTitle.replace(/^["']|["']$/g, '');
  }, [podcastTitle]);

  // Animation values
  const playButtonScale = useSharedValue(1);
  const progressBarWidth = useSharedValue(0);

  // Derived state
  const isLoaded = Boolean(activeTrack);
  const isPlaying = playbackState.state === State.Playing;
  const isBuffering = playbackState.state === State.Buffering || playbackState.state === State.Loading;
  const isLoading = playbackState.state === State.Loading;

  // Progress calculations
  const progressPercentage = useMemo(() => {
    if (!progress.duration || progress.duration === 0) return 0;
    return Math.min(Math.max((progress.position / progress.duration) * 100, 0), 100);
  }, [progress.position, progress.duration]);

  const bufferedPercentage = useMemo(() => {
    if (!progress.duration || progress.duration === 0) return 0;
    return Math.min(Math.max((progress.buffered / progress.duration) * 100, 0), 100);
  }, [progress.buffered, progress.duration]);

  // Human time formatter
  const formatTime = useCallback((sec: number) => {
    if (!isFinite(sec)) return '0:00';
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${m}:${r.toString().padStart(2, '0')}`;
  }, []);

  const currentTime = formatTime(progress.position || 0);
  const totalTime = formatTime(progress.duration || 0);
  // Total time only on right
  // const remainingTime = `-${formatTime((progress.duration || 0) - (progress.position || 0))}`;

  // Progress bar width for positioning thumb
  const [progressBarPixelWidth, setProgressBarPixelWidth] = useState(0);

  // Get gradient colors based on podcast title
  const getGradientColors = useCallback(() => {
    const gradients = [
      ['#4A90E2', '#8E44AD'], // Blue to Purple
      ['#E67E22', '#E74C3C'], // Orange to Red
      ['#16A085', '#2980B9'], // Teal to Blue
      ['#8E44AD', '#E74C3C'], // Purple to Red
      ['#F39C12', '#E74C3C'], // Amber to Red
      ['#27AE60', '#16A085'], // Green to Teal
      ['#2980B9', '#6B5B95'], // Blue to Purple
      ['#E94B6F', '#8E44AD'], // Rose to Purple
      ['#1ABC9C', '#27AE60'], // Turquoise to Green
      ['#C0392B', '#8E44AD'], // Red to Purple
      ['#4A90E2', '#1ABC9C'], // Blue to Turquoise
      ['#E67E22', '#C0392B'], // Orange to Deep Red
      ['#5B6FB0', '#E94B6F'], // Indigo to Rose
      ['#27AE60', '#2980B9'], // Green to Blue
      ['#F39C12', '#16A085'], // Amber to Teal
    ];

    const hash = cleanTitle.split('').reduce((acc, char) => {
      return char.charCodeAt(0) + ((acc << 5) - acc);
    }, 0);

    const index = Math.abs(hash) % gradients.length;
    return gradients[index];
  }, [podcastTitle]);

  // Get initials from podcast title
  const getThumbnailText = useCallback(() => {
    return podcastTitle
      .split(' ')
      .map(word => word[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  }, [podcastTitle]);

  // Audio controls
  const handlePlayPause = useCallback(async () => {
    try {
      playButtonScale.value = withSpring(0.9, { damping: 20, stiffness: 200 }, () => {
        playButtonScale.value = withSpring(1, { damping: 20, stiffness: 200 });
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

      const touchProgress = Math.max(0, Math.min(1, event.x / progressBarWidth.value));
      const seekTime = touchProgress * progress.duration;
      runOnJS(TrackPlayer.seekTo)(seekTime);
    });

  // Progress bar tap gesture
  const progressTap = Gesture.Tap()
    .onStart((event) => {
      if (!progress.duration || progressBarWidth.value === 0) return;

      runOnJS(Haptics.impactAsync)(Haptics.ImpactFeedbackStyle.Light);

      const touchProgress = Math.max(0, Math.min(1, event.x / progressBarWidth.value));
      const seekTime = touchProgress * progress.duration;
      runOnJS(TrackPlayer.seekTo)(seekTime);
    });

  // Animated styles
  const playButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: playButtonScale.value }],
  }));

  // Don't render if no track is loaded
  if (!isLoaded) {
    return null;
  }

  const PlayerContent = (
    <View style={[styles.playerRow, embedded ? styles.playerRowEmbedded : null]}>
      {/* Thumbnail hidden in embedded mode to blend with backdrop */}
      {!embedded && (
        <LinearGradient
          colors={getGradientColors()}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.thumbnail}
        >
          <Text style={styles.thumbnailText}>{getThumbnailText()}</Text>
        </LinearGradient>
      )}

      {/* Title and controls */}
      <View style={styles.contentContainer}>
        {/* Left-aligned title + Podcast pill; play button aligned with name */}
        <View style={styles.headerRow}>
          <TouchableOpacity
            onPress={onCollapse}
            activeOpacity={0.7}
            hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            style={styles.collapseButton}
          >
            <Ionicons name="chevron-down" size={18} color="#FFFFFF" style={styles.expandedArrow} />
          </TouchableOpacity>
          <View style={styles.titleLeftGroup}>
            <Text style={[styles.title, styles.titleLeft]} numberOfLines={1}>
              {cleanTitle}
            </Text>
          </View>
          <View style={styles.controlButtonsGroup}>
            <Animated.View style={[playButtonStyle, styles.playButtonWrapperAligned]}>
              <TouchableOpacity
                style={styles.playButton}
                onPress={handlePlayPause}
                activeOpacity={0.8}
              >
                {isLoading || isBuffering ? (
                  <Ionicons name="refresh" size={16} color="#FFFFFF" />
                ) : (
                  <Ionicons
                    name={isPlaying ? 'pause' : 'play'}
                    size={16}
                    color="#FFFFFF"
                    style={!isPlaying ? { marginLeft: 1 } : {}}
                  />
                )}
              </TouchableOpacity>
            </Animated.View>
          </View>
        </View>

        {/* Progress bar */}
        <GestureDetector gesture={Gesture.Exclusive(progressGesture, progressTap)}>
          <View
            style={styles.progressBarContainer}
            onLayout={(event) => {
              const w = event.nativeEvent.layout.width;
              progressBarWidth.value = w;
              setProgressBarPixelWidth(w);
            }}
          >
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.bufferedFill,
                  { width: `${bufferedPercentage}%` }
                ]}
              />
              <View style={[styles.progressFill, { width: `${progressPercentage}%` }]} />
              {/* Scrub thumb */}
              {progressBarPixelWidth > 0 && (
                <View
                  style={[
                    styles.progressThumb,
                    {
                      left: Math.max(
                        0,
                        Math.min(
                          progressBarPixelWidth - 6,
                          (progressBarPixelWidth * progressPercentage) / 100 - 3
                        )
                      ),
                    },
                  ]}
                />
              )}
            </View>
          </View>
        </GestureDetector>
        {/* Time labels */}
        <View style={styles.timeRow}>
          <Text style={styles.timeText}>{currentTime}</Text>
          <Text style={[styles.timeText, styles.timeTextDim]}>{totalTime}</Text>
        </View>
      </View>
    </View>
  );

  // Collapsed mini player - just name and total length
  if (collapsed) {
    return (
      <GestureHandlerRootView>
        <Animated.View style={[styles.collapsedContainer, style]}>
          {embedded ? (
            <View style={styles.collapsedEmbeddedContainer}>
              <TouchableOpacity
                style={styles.collapsedContent}
                onPress={onExpand}
                activeOpacity={0.7}
              >
                <Ionicons name="chevron-up" size={16} color="#FFFFFF" style={styles.collapsedArrow} />
                <Text style={styles.collapsedTitle} numberOfLines={1}>
                  {cleanTitle}
                </Text>
                <Text style={styles.collapsedTime}>{totalTime}</Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={styles.collapsedGlassContainer}>
              <BlurView intensity={40} tint="light" style={styles.collapsedBlur}>
                <TouchableOpacity
                  style={styles.collapsedContent}
                  onPress={onExpand}
                  activeOpacity={0.7}
                >
                  <Ionicons name="chevron-up" size={16} color="#FFFFFF" style={styles.collapsedArrow} />
                  <Text style={styles.collapsedTitle} numberOfLines={1}>
                    {cleanTitle}
                  </Text>
                  <Text style={styles.collapsedTime}>{totalTime}</Text>
                </TouchableOpacity>
              </BlurView>
            </View>
          )}
        </Animated.View>
      </GestureHandlerRootView>
    );
  }

  return (
    <GestureHandlerRootView>
      <Animated.View style={[styles.container, style]}>
        {embedded ? (
          // Embedded mode: no glass background; blend into parent backdrop
          <View style={styles.embeddedContainer}>{PlayerContent}</View>
        ) : (
          // Glass mode: simple light blur
          <View style={styles.glassContainer}>
            <BlurView intensity={40} tint="light" style={styles.simpleBlur}>
              {PlayerContent}
            </BlurView>
          </View>
        )}
      </Animated.View>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  container: {
    width: Math.min(screenWidth * 0.82, screenWidth - spacing(36)),
    backgroundColor: 'transparent',
    zIndex: 0,
    alignSelf: 'center',
    marginHorizontal: 0,
    marginVertical: 0,
  },
  embeddedContainer: {
    backgroundColor: 'transparent',
  },
  playerRowEmbedded: {
    // Slightly tighter padding when embedded to blend with backdrop
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  glassContainer: {
    position: 'relative',
    width: '100%',
    borderRadius: 16,
    overflow: 'hidden',
  },
  // Simple blur background
  simpleBlur: {
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    overflow: 'hidden',
  },
  playerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 12,
    minHeight: 56,
  },
  // Gradient thumbnail
  thumbnail: {
    width: 40,
    height: 40,
    borderRadius: 8,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 0,
  },
  thumbnailText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
    fontFamily: Platform.select({
      ios: 'Georgia',
      android: 'serif',
      default: 'Georgia',
    }),
  },
  // Content container
  contentContainer: {
    flex: 1,
    justifyContent: 'space-between',
    minHeight: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    marginTop: 4, // keep title position stable
    gap: 8,
  },
  expandedArrow: {
    flexShrink: 0,
  },
  title: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  titleLeftGroup: {
    flex: 1,
    flexDirection: 'column',
    alignItems: 'flex-start',
    gap: 0,
    minWidth: 0,
    marginTop: 6, // align title with play button
  },
  titleLeft: {
    textAlign: 'left',
    flexShrink: 1,
  },
  podcastCaption: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.6)',
    letterSpacing: 0.2,
    marginTop: 1,
  },
  podcastTag: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
    color: 'rgba(255,255,255,0.9)',
    fontSize: 11,
    fontWeight: '600',
  },
  controlButtonsGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  playButtonWrapperAligned: {
    marginRight: 0, // flush with content edge (matches scrub bar)
    marginTop: 0, // adjust vertical position
  },
  playButton: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.35)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  // Progress bar
  progressBarContainer: {
    width: '100%',
    height: 14,
    justifyContent: 'center',
    marginTop: 4, // spacing from title/button row
  },
  progressTrack: {
    height: PROGRESS_HEIGHT,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: PROGRESS_HEIGHT / 2,
    position: 'relative',
    overflow: 'hidden',
  },
  bufferedFill: {
    position: 'absolute',
    height: PROGRESS_HEIGHT,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    borderRadius: PROGRESS_HEIGHT / 2,
  },
  progressFill: {
    height: PROGRESS_HEIGHT,
    borderRadius: PROGRESS_HEIGHT / 2,
    minWidth: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.8)',
  },
  progressThumb: {
    position: 'absolute',
    top: -3,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.25,
    shadowRadius: 2,
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  timeText: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.8)',
    letterSpacing: 0.2,
  },
  timeTextDim: {
    color: 'rgba(255,255,255,0.6)',
  },
  // Collapsed player styles
  collapsedContainer: {
    width: Math.min(screenWidth * 0.82, screenWidth - spacing(36)),
    backgroundColor: 'transparent',
    zIndex: 0,
    alignSelf: 'center',
    marginHorizontal: 0,
    marginVertical: 0,
  },
  collapsedEmbeddedContainer: {
    backgroundColor: 'transparent',
  },
  collapsedGlassContainer: {
    position: 'relative',
    width: '100%',
    borderRadius: 12,
    overflow: 'hidden',
  },
  collapsedBlur: {
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    overflow: 'hidden',
  },
  collapsedContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    minHeight: 36,
  },
  collapsedArrow: {
    marginRight: 4,
    flexShrink: 0,
  },
  collapsedTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  collapsedTime: {
    fontSize: 10,
    color: 'rgba(255,255,255,0.7)',
    letterSpacing: 0.2,
    flexShrink: 0,
    marginRight: 8,
  },
  collapseButton: {
    padding: 6,
    marginLeft: -6,
    marginRight: 2,
  },
});
