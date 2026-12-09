import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Modal,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LiquidGlassView } from '@callstack/liquid-glass';
import { theme } from '../styles/theme';
import { spacing, fontSize, moderateScale } from '../utils/responsive';
interface RSVPReaderProps {
  text: string;
  onClose: () => void;
}

export default function RSVPReader({ text, onClose }: RSVPReaderProps) {
  const [words, setWords] = useState<string[]>([]);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [wpm, setWpm] = useState(350);
  const intervalRef = useRef<NodeJS.Timeout | null>(null);
  const insets = useSafeAreaInsets();

  useEffect(() => {
    // Add null safety to prevent Hermes VM crashes on undefined text
    const processedWords = (text || '')
      .trim()
      .split(/\s+/)
      .filter((word) => word.length > 0)
      .map((word) => {
        if (word.match(/[.!?]$/)) {
          return word + ' ';
        }
        return word;
      });
    setWords(processedWords);
  }, [text]);

  useEffect(() => {
    if (isPlaying && currentIndex < words.length) {
      const currentWord = words[currentIndex];
      const hasPunctuation = currentWord.includes(' ');
      const delay = (60000 / wpm) * (hasPunctuation ? 1.5 : 1);

      intervalRef.current = setTimeout(() => {
        setCurrentIndex((prev) => prev + 1);
      }, delay);
    } else if (currentIndex >= words.length) {
      setIsPlaying(false);
      setCurrentIndex(0);
    }

    return () => {
      if (intervalRef.current) {
        clearTimeout(intervalRef.current);
      }
    };
  }, [isPlaying, currentIndex, words, wpm]);

  const togglePlayPause = () => {
    setIsPlaying(!isPlaying);
  };

  const reset = () => {
    setIsPlaying(false);
    setCurrentIndex(0);
  };

  const skip = (direction: number) => {
    const newIndex = Math.max(0, Math.min(words.length - 1, currentIndex + direction * 10));
    setCurrentIndex(newIndex);
  };

  const currentWord = words[currentIndex] || '';
  const progress = words.length > 0 ? (currentIndex / words.length) * 100 : 0;

  return (
    <Modal
      animationType="fade"
      transparent={false}
      visible={true}
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View style={[styles.header, { paddingTop: insets.top + spacing(20) }]}>
          <Text style={styles.headerTitle}>Speed Reader</Text>
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}>
            <Ionicons name="close" size={28} color={theme.colors.text.primary} />
          </TouchableOpacity>
        </View>

        <View style={styles.displayContainer}>
          <View style={styles.wordDisplay}>
            <Text style={styles.word}>{currentWord.replace(' ', '')}</Text>
          </View>
          <View style={styles.progressBar}>
            <View style={[styles.progressFill, { width: `${progress}%` }]} />
          </View>
          <Text style={styles.progressText}>
            {currentIndex} / {words.length} words
          </Text>
        </View>

        <View style={styles.controls}>
          <View style={styles.speedControl}>
            <View style={styles.speedButtons}>
              <TouchableOpacity
                style={styles.speedButton}
                onPress={() => setWpm(Math.max(100, wpm - 50))}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                {Platform.OS === 'ios' ? (
                  <LiquidGlassView
                    style={styles.glassControl}
                    effect="regular"
                    colorScheme="dark"
                    interactive={true}
                  >
                    <Ionicons name="remove" size={24} color="#FFFFFF" />
                  </LiquidGlassView>
                ) : (
                  <BlurView
                    tint="default"
                    intensity={50}
                    style={styles.glassControl}
                  >
                    <Ionicons name="remove" size={24} color="#FFFFFF" />
                  </BlurView>
                )}
              </TouchableOpacity>
              <View style={styles.speedValueBox}>
                <Text style={styles.speedValue}>{wpm}</Text>
                <Text style={styles.speedUnit}>WPM</Text>
              </View>
              <TouchableOpacity
                style={styles.speedButton}
                onPress={() => setWpm(Math.min(800, wpm + 50))}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                {Platform.OS === 'ios' ? (
                  <LiquidGlassView
                    style={styles.glassControl}
                    effect="regular"
                    colorScheme="dark"
                    interactive={true}
                  >
                    <Ionicons name="add" size={24} color="#FFFFFF" />
                  </LiquidGlassView>
                ) : (
                  <BlurView
                    tint="default"
                    intensity={50}
                    style={styles.glassControl}
                  >
                    <Ionicons name="add" size={24} color="#FFFFFF" />
                  </BlurView>
                )}
              </TouchableOpacity>
            </View>
            <Text style={styles.finishTimeText}>
              {(() => {
                const remainingWords = words.length - currentIndex;
                const remainingSeconds = Math.ceil((remainingWords / wpm) * 60);
                const hours = Math.floor(remainingSeconds / 3600);
                const minutes = Math.floor((remainingSeconds % 3600) / 60);

                if (hours > 0) {
                  return `${hours}h ${minutes}m remaining`;
                }
                return `${minutes} minutes remaining`;
              })()}
            </Text>
          </View>

          <View style={styles.playbackControls}>
            <TouchableOpacity
              style={styles.controlButton}
              onPress={() => skip(-1)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              {Platform.OS === 'ios' ? (
                <LiquidGlassView
                  style={styles.glassControl}
                  effect="regular"
                  colorScheme="dark"
                  interactive={true}
                >
                  <Ionicons name="play-back" size={24} color="#FFFFFF" />
                </LiquidGlassView>
              ) : (
                <BlurView
                  tint="default"
                  intensity={50}
                  style={styles.glassControl}
                >
                  <Ionicons name="play-back" size={24} color="#FFFFFF" />
                </BlurView>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.playButton}
              onPress={togglePlayPause}
              activeOpacity={0.8}
            >
              <Ionicons
                name={isPlaying ? 'pause' : 'play'}
                size={32}
                color="#000000"
              />
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.controlButton}
              onPress={() => skip(1)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              {Platform.OS === 'ios' ? (
                <LiquidGlassView
                  style={styles.glassControl}
                  effect="regular"
                  colorScheme="dark"
                  interactive={true}
                >
                  <Ionicons name="play-forward" size={24} color="#FFFFFF" />
                </LiquidGlassView>
              ) : (
                <BlurView
                  tint="default"
                  intensity={50}
                  style={styles.glassControl}
                >
                  <Ionicons name="play-forward" size={24} color="#FFFFFF" />
                </BlurView>
              )}
            </TouchableOpacity>
          </View>

          <TouchableOpacity style={styles.resetButton} onPress={reset} activeOpacity={0.7}>
            <Text style={styles.resetText}>Reset</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0F0F0F',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing(32),
    paddingBottom: spacing(16),
    backgroundColor: '#0F0F0F',
  },
  headerTitle: {
    fontSize: fontSize(18),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.primary,
  },
  displayContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing(20),
  },
  wordDisplay: {
    minHeight: moderateScale(100),
    justifyContent: 'center',
    alignItems: 'center',
  },
  word: {
    fontSize: fontSize(48),
    fontWeight: theme.typography.fontWeight.semibold,
    color: '#E8E8E8',
    textAlign: 'center',
  },
  progressBar: {
    width: '80%',
    height: moderateScale(3),
    backgroundColor: 'rgba(125, 194, 199, 0.2)',
    borderRadius: moderateScale(2),
    marginTop: spacing(40),
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: theme.colors.primaryLight,
  },
  progressText: {
    color: '#9CA3AF',
    fontSize: fontSize(14),
    marginTop: spacing(10),
  },
  controls: {
    padding: spacing(20),
  },
  speedControl: {
    marginBottom: spacing(30),
    alignItems: 'center',
  },
  speedButtons: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing(16),
  },
  speedButton: {
    overflow: 'hidden',
  },
  speedValueBox: {
    minWidth: moderateScale(80),
    alignItems: 'center',
  },
  speedValue: {
    color: '#D5D5D5',
    fontSize: fontSize(28),
    fontWeight: theme.typography.fontWeight.semibold,
  },
  speedUnit: {
    color: '#9CA3AF',
    fontSize: fontSize(12),
    fontWeight: theme.typography.fontWeight.medium,
    marginTop: spacing(2),
  },
  finishTimeText: {
    color: '#9CA3AF',
    fontSize: fontSize(13),
    marginTop: spacing(12),
    fontWeight: theme.typography.fontWeight.medium,
  },
  playbackControls: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: spacing(24),
    marginBottom: spacing(16),
  },
  controlButton: {
    overflow: 'hidden',
  },
  glassControl: {
    width: moderateScale(44),
    height: moderateScale(44),
    borderRadius: moderateScale(22),
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  playButton: {
    width: moderateScale(70),
    height: moderateScale(70),
    borderRadius: moderateScale(35),
    backgroundColor: theme.colors.primaryLight,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: theme.colors.primaryLight,
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
    elevation: 8,
  },
  resetButton: {
    alignItems: 'center',
    paddingVertical: spacing(12),
    paddingHorizontal: spacing(20),
  },
  resetText: {
    color: theme.colors.primaryLight,
    fontSize: fontSize(16),
    fontWeight: theme.typography.fontWeight.semibold,
  },
});
