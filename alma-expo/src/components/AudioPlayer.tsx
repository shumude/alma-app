import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  Animated,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Audio } from 'expo-audio';
import * as Speech from 'expo-speech';
import Slider from '@react-native-community/slider';

interface AudioPlayerProps {
  audioUrl?: string;
  text?: string;
  isAudioSource: boolean;
  onClose?: () => void;
}

export default function AudioPlayer({ audioUrl, text, isAudioSource, onClose }: AudioPlayerProps) {
  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [duration, setDuration] = useState(0);
  const [position, setPosition] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1.0);
  const [isTTSSpeaking, setIsTTSSpeaking] = useState(false);

  const soundRef = useRef<Audio.Sound | null>(null);
  const fadeAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();

    return () => {
      cleanup();
    };
  }, []);

  useEffect(() => {
    if (isAudioSource && audioUrl) {
      loadAudio();
    }
  }, [audioUrl, isAudioSource]);

  const cleanup = async () => {
    if (soundRef.current) {
      await soundRef.current.unloadAsync();
      soundRef.current = null;
    }
    Speech.stop();
  };

  const loadAudio = async () => {
    if (!audioUrl) return;

    setIsLoading(true);
    try {
      await Audio.setAudioModeAsync({
        allowsRecordingIOS: false,
        playsInSilentModeIOS: true,
        staysActiveInBackground: false,
        shouldDuckAndroid: true,
      });

      const { sound } = await Audio.Sound.createAsync(
        { uri: audioUrl },
        { shouldPlay: false },
        onPlaybackStatusUpdate
      );

      soundRef.current = sound;

      const status = await sound.getStatusAsync();
      if (status.isLoaded) {
        setDuration(status.durationMillis || 0);
      }
    } catch (error) {
      console.error('Error loading audio:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const onPlaybackStatusUpdate = (status: any) => {
    if (status.isLoaded) {
      setPosition(status.positionMillis || 0);
      setIsPlaying(status.isPlaying);

      if (status.didJustFinish) {
        setIsPlaying(false);
        setPosition(0);
      }
    }
  };

  const handlePlayPause = async () => {
    if (isAudioSource && soundRef.current) {
      // Handle audio file playback
      if (isPlaying) {
        await soundRef.current.pauseAsync();
      } else {
        await soundRef.current.playAsync();
      }
    } else if (text) {
      // Handle TTS
      if (isTTSSpeaking) {
        Speech.stop();
        setIsTTSSpeaking(false);
        setIsPlaying(false);
      } else {
        Speech.speak(text, {
          language: 'en',
          pitch: 1.0,
          rate: playbackRate,
          onDone: () => {
            setIsTTSSpeaking(false);
            setIsPlaying(false);
          },
          onStopped: () => {
            setIsTTSSpeaking(false);
            setIsPlaying(false);
          },
          onStart: () => {
            setIsTTSSpeaking(true);
            setIsPlaying(true);
          },
        });
      }
    }
  };

  const handleSeek = async (value: number) => {
    if (soundRef.current) {
      await soundRef.current.setPositionAsync(value);
      setPosition(value);
    }
  };

  const handleSpeedChange = async () => {
    const speeds = [0.5, 0.75, 1.0, 1.25, 1.5, 2.0];
    const currentIndex = speeds.indexOf(playbackRate);
    const nextIndex = (currentIndex + 1) % speeds.length;
    const newRate = speeds[nextIndex];

    setPlaybackRate(newRate);

    if (soundRef.current) {
      await soundRef.current.setRateAsync(newRate, true);
    }
  };

  const formatTime = (milliseconds: number) => {
    const totalSeconds = Math.floor(milliseconds / 1000);
    const minutes = Math.floor(totalSeconds / 60);
    const seconds = totalSeconds % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  };

  const handleSkipBackward = async () => {
    if (soundRef.current) {
      const newPosition = Math.max(0, position - 10000);
      await handleSeek(newPosition);
    }
  };

  const handleSkipForward = async () => {
    if (soundRef.current) {
      const newPosition = Math.min(duration, position + 10000);
      await handleSeek(newPosition);
    }
  };

  return (
    <Animated.View
      style={[
        styles.container,
        {
          opacity: fadeAnim,
          transform: [{
            translateY: fadeAnim.interpolate({
              inputRange: [0, 1],
              outputRange: [20, 0],
            }),
          }],
        },
      ]}
    >
      <View style={styles.header}>
        <Text style={styles.title}>
          {isAudioSource ? 'Audio Player' : 'Text-to-Speech'}
        </Text>
        {onClose && (
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <Ionicons name="close" size={24} color="#999" />
          </TouchableOpacity>
        )}
      </View>

      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#98DDE4" />
        </View>
      ) : (
        <>
          {isAudioSource && soundRef.current && (
            <View style={styles.progressContainer}>
              <Text style={styles.timeText}>{formatTime(position)}</Text>
              <Slider
                style={styles.slider}
                minimumValue={0}
                maximumValue={duration}
                value={position}
                onSlidingComplete={handleSeek}
                minimumTrackTintColor="#98DDE4"
                maximumTrackTintColor="#333"
                thumbTintColor="#98DDE4"
              />
              <Text style={styles.timeText}>{formatTime(duration)}</Text>
            </View>
          )}

          <View style={styles.controls}>
            {isAudioSource && (
              <TouchableOpacity
                style={styles.controlButton}
                onPress={handleSkipBackward}
              >
                <Ionicons name="play-back" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.playButton}
              onPress={handlePlayPause}
              disabled={isLoading}
            >
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={32}
                color="#FFFFFF"
              />
            </TouchableOpacity>

            {isAudioSource && (
              <TouchableOpacity
                style={styles.controlButton}
                onPress={handleSkipForward}
              >
                <Ionicons name="play-forward" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            )}
          </View>

          <TouchableOpacity
            style={styles.speedButton}
            onPress={handleSpeedChange}
          >
            <Text style={styles.speedText}>{playbackRate}x</Text>
          </TouchableOpacity>

          {!isAudioSource && text && (
            <View style={styles.ttsInfo}>
              <Ionicons name="information-circle-outline" size={16} color="#666" />
              <Text style={styles.ttsInfoText}>
                Using text-to-speech for this content
              </Text>
            </View>
          )}
        </>
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    padding: 20,
    marginHorizontal: 20,
    marginVertical: 10,
    borderWidth: 1,
    borderColor: '#333',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  title: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  closeButton: {
    padding: 4,
  },
  loadingContainer: {
    paddingVertical: 20,
    alignItems: 'center',
  },
  progressContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  slider: {
    flex: 1,
    height: 40,
    marginHorizontal: 10,
  },
  timeText: {
    fontSize: 12,
    color: '#999',
    minWidth: 40,
  },
  controls: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 20,
    marginBottom: 15,
  },
  controlButton: {
    padding: 10,
    borderRadius: 25,
    backgroundColor: '#2a2a2a',
  },
  playButton: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#98DDE4',
    justifyContent: 'center',
    alignItems: 'center',
  },
  speedButton: {
    alignSelf: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    backgroundColor: '#2a2a2a',
  },
  speedText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#98DDE4',
  },
  ttsInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 15,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#333',
  },
  ttsInfoText: {
    fontSize: 12,
    color: '#666',
  },
});