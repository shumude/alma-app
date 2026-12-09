import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  Dimensions,
  AppState,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomSpacing } from '../utils/useBottomSpacing';
import { Ionicons } from '@expo/vector-icons';
import {
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
  AudioModule,
  setAudioModeAsync,
} from 'expo-audio';
import * as FileSystem from 'expo-file-system';
import { v4 as uuidv4 } from 'uuid';
import Animated, {
  FadeIn,
  FadeOut,
  ZoomIn,
  ZoomOut,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
} from 'react-native-reanimated';
import { api } from '../services/api';
import { isApiError } from '../types';
import { supabase } from '../config/supabase';
import { storageService } from '../services/storage';
import { localStorageService } from '../services/localStorage';
import { syncQueue } from '../services/syncQueue';
import { authService } from '../services/auth';
import { transcriptionSettings } from '../services/transcriptionSettings';
import { storageSettings } from '../services/storageSettings';
import { theme } from '../styles/theme';
import { dimensions, spacing, fontSize, responsive, moderateScale } from '../utils/responsive';
import { LinearGradient } from 'expo-linear-gradient';
import { GlassCard } from '../components/ui/Premium';
import { SoundwaveVisualizer } from '../components/SoundwaveVisualizer';

export default function CaptureScreen({ navigation }: any) {
  const insets = useSafeAreaInsets();
  const bottomSpacing = useBottomSpacing();
  // Use HIGH_QUALITY preset as recommended in docs
  const audioRecorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY, (status) => {
    console.log('🎵 Recorder status callback:', status);
  });
  const recorderState = useAudioRecorderState(audioRecorder, 50); // Faster updates for metering
  
  const [duration, setDuration] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcriptionStatus, setTranscriptionStatus] = useState('');
  const [hasPermission, setHasPermission] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const appState = useRef(AppState.currentState);
  const smoothedLevel = useRef(0);
  
  // Animation values
  const pulseScale = useSharedValue(1);
  const recordScale = useSharedValue(1);

  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (recorderState.isRecording) {
      interval = setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);
      
      // Start pulse animation
      pulseScale.value = withRepeat(
        withSequence(
          withTiming(1.1, { duration: 800, easing: Easing.inOut(Easing.ease) }),
          withTiming(1.0, { duration: 800, easing: Easing.inOut(Easing.ease) })
        ),
        -1
      );
    } else {
      pulseScale.value = withTiming(1);
    }
    return () => clearInterval(interval);
  }, [recorderState.isRecording]);

  // Monitor app state for background recording
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        console.log('📱 [CAPTURE] App returned to foreground');
        if (recorderState.isRecording) {
          console.log('✅ [CAPTURE] Recording is still active');
        }
      } else if (nextAppState === 'background' && recorderState.isRecording) {
        console.log('📱 [CAPTURE] App went to background, recording continues');
      }
      appState.current = nextAppState;
    });

    return () => subscription.remove();
  }, [recorderState.isRecording]);

  // Real audio metering for visualization
  useEffect(() => {
    // Helper to convert dB to 0-1 range
    const normalizeDB = (db?: number) => {
      if (db === undefined || Number.isNaN(db)) return 0;
      // Clamp between -60 and 0 dB (treat -60 as silence)
      const clamped = Math.max(-60, Math.min(0, db));
      return (clamped + 60) / 60;
    };

    // Smooth values to reduce jitter
    const smooth = (prev: number, next: number, amount = 0.25) => {
      return prev + (next - prev) * amount;
    };

    let animationFrame: number;

    const updateLevel = () => {
      if (recorderState.isRecording) {
        // Get metering value from recorder state (-160 to 0 dB on iOS)
        const db = recorderState.metering;
        const normalized = normalizeDB(db);
        
        // Smooth the value to reduce jitter
        smoothedLevel.current = smooth(smoothedLevel.current, normalized, 0.3);
        
        // Add slight variation to make it look more lively
        const wobble = Math.sin(Date.now() / 200) * 0.02;
        const finalLevel = Math.max(0, Math.min(1, smoothedLevel.current + wobble));
        
        setAudioLevel(finalLevel);
        
        // Log occasionally for debugging
        if (Math.random() < 0.05) {
        }
      } else {
        smoothedLevel.current = smooth(smoothedLevel.current, 0, 0.1);
        setAudioLevel(smoothedLevel.current);
      }

      animationFrame = requestAnimationFrame(updateLevel);
    };

    if (recorderState.isRecording || smoothedLevel.current > 0.01) {
      updateLevel();
    }

    return () => {
      if (animationFrame) cancelAnimationFrame(animationFrame);
    };
  }, [recorderState.isRecording, recorderState.metering]);

  useEffect(() => {
    const setupRecording = async () => {
      try {
        // Request recording permissions using canonical pattern
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        console.log('Permission response:', perm);
        
        if (perm.granted) {
          setHasPermission(true);
          
          // Set audio session for recording using canonical pattern
          await setAudioModeAsync({
            allowsRecording: true,      // puts AVAudioSession in PlayAndRecord
            playsInSilentMode: true,    // optional but common
          });
          console.log('Audio recording setup complete');
        } else {
          setHasPermission(false);
          Alert.alert('Mic permission required');
        }
      } catch (error) {
        console.error('Setup recording error:', error);
        setHasPermission(false);
      }
    };
    
    setupRecording();
  }, []);

  const startRecording = async () => {
    if (!hasPermission) {
      Alert.alert('Permission Required', 'Microphone access is required to record audio.');
      return;
    }

    try {
      console.log('🎙️ Starting recording using canonical expo-audio pattern...');
      
      // Reassert the mode in case something changed it (canonical pattern)
      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      console.log('✅ Audio session reasserted for recording');
      
      // Canonical prepare → record pattern
      await audioRecorder.prepareToRecordAsync();
      console.log('✅ Recorder prepared');
      
      // Log status after prepare
      const prepareStatus = await audioRecorder.getStatus();
      console.log('📊 Status after prepare:', prepareStatus);
      
      audioRecorder.record();
      console.log('✅ Recording started');
      
      // Verify recording started
      setTimeout(async () => {
        const status = await audioRecorder.getStatus();
        console.log('📊 Recording status check:', status);
        if (status.isRecording) {
          console.log('🎉 Recording successfully verified!');
        } else {
          console.log('❌ Recording verification failed');
        }
      }, 100);
      
      setDuration(0);
      smoothedLevel.current = 0; // Reset smoothed level
      
      recordScale.value = withTiming(0.95, { duration: 100 });
    } catch (error) {
      console.error('Start recording error:', error);
      Alert.alert('Error', 'Failed to start recording: ' + error.message);
    }
  };

  const stopRecording = async () => {
    if (!recorderState.isRecording) return;

    try {
      recordScale.value = withTiming(1, { duration: 100 });
      
      console.log('Stopping recording...');
      await audioRecorder.stop();
      console.log('Recording stopped');
      
      // Reset audio session for playback using canonical pattern
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
      console.log('✅ Audio session reset for playback');
      
      // In expo-audio, URI is available on the recorder object after stop()
      const uri = audioRecorder.uri;
      console.log('Recording URI from recorder.uri:', uri);
      
      if (uri) {
        promptForFileName(uri);
      } else {
        console.error('No URI available on recorder.uri');
        Alert.alert('Error', 'No audio file was created');
      }
      
      setDuration(0);
    } catch (error) {
      console.error('Stop recording error:', error);
      Alert.alert('Error', 'Failed to stop recording: ' + error.message);
    }
  };

  const promptForFileName = (uri: string) => {
    const defaultName = `Recording ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;
    
    Alert.prompt(
      'Name your recording',
      'Enter a name for this recording:',
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            // User cancelled, delete the temporary recording
            console.log('Recording cancelled by user');
          }
        },
        {
          text: 'Save',
          onPress: (fileName) => {
            const finalName = fileName?.trim() || defaultName;
            processRecording(uri, finalName);
          }
        }
      ],
      'plain-text',
      defaultName
    );
  };

  const processRecording = async (uri: string, customTitle?: string) => {
    setIsProcessing(true);
    setTranscriptionStatus('Saving recording...');

    try {
      const fileInfo = await FileSystem.getInfoAsync(uri);
      
      if (!fileInfo.exists) {
        throw new Error('Recording file not found');
      }

      const userId = authService.getCurrentUserId();
      if (!userId) {
        throw new Error('You must be logged in to record');
      }

      // Generate UUID for the source
      const sourceId = uuidv4();
      
      // Load current settings to determine source behavior
      const storageConfig = await storageSettings.loadSettings();
      const transcriptionConfig = await transcriptionSettings.loadSettings();
      
      // Determine if this should be an ephemeral source
      // Ephemeral when: transcription=cloud AND storage=local (for temporary upload during transcription)
      const isEphemeralSource = transcriptionConfig.mode === 'cloud' && storageConfig.mode === 'local';
      
      console.log('📦 Source creation settings:', {
        transcriptionMode: transcriptionConfig.mode,
        storageMode: storageConfig.mode,
        isEphemeral: isEphemeralSource
      });

      // Save audio file using content-addressable storage
      const audioContent = await localStorageService.storeAudioContent(uri);
      
      console.log(`📦 Stored audio content: ${audioContent.contentId.substring(0, 16)}... (${audioContent.size} bytes)`);

      const newSource = {
        id: sourceId,
        user_id: userId,
        title: customTitle || `Recording ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`,
        type: 'audio' as const,
        
        // Content-addressable storage
        audio_content_id: audioContent.contentId,
        
        is_ephemeral: isEphemeralSource,
        created_at: new Date().toISOString(),
        last_opened_at: new Date().toISOString(),
        
        // Offline-first fields
        sync_status: 'pending' as const,
        retry_count: 0,
        
        // Content metadata
        audio_size: audioContent.size
      };

      // Save metadata locally
      await localStorageService.saveSourceMetadata(newSource);

      // Only add to sync queue if cloud storage is enabled AND not ephemeral
      if (storageConfig.mode === 'cloud' && !isEphemeralSource) {
        console.log('📤 Adding recording to sync queue for cloud upload');
        await syncQueue.addToQueue(newSource, 3); // Medium priority for upload
      } else if (isEphemeralSource) {
        console.log('⏰ Ephemeral source created: audio will be uploaded temporarily for cloud transcription only');
      } else {
        console.log('💾 Local-only mode: skipping cloud sync for recording');
      }

      setIsProcessing(false);
      setTranscriptionStatus('');

      // Check current settings for better messaging
      const transcriptionModeText = transcriptionConfig.mode === 'local' ? 'local' : 'cloud';
      let message = `Your recording has been saved. You can transcribe it using ${transcriptionModeText} transcription from the Focus screen.`;
      
      if (isEphemeralSource) {
        message = `Your recording has been saved locally. When you transcribe it using cloud transcription, the audio will be uploaded temporarily and then deleted from the cloud for privacy.`;
      }

      Alert.alert(
        'Recording Saved',
        message,
        [
          {
            text: 'View in Library',
            onPress: () => navigation.navigate('Library'),
          },
          { text: 'OK', style: 'cancel' },
        ]
      );

    } catch (error) {
      console.error('Failed to save recording:', error);
      Alert.alert('Error', 'Failed to save recording');
      setIsProcessing(false);
      setTranscriptionStatus('');
    }
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  const recordButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: recordScale.value }],
  }));

  return (
    <SafeAreaView style={styles.container}>
      <View style={[styles.content, { paddingBottom: bottomSpacing }]}>
          {/* Header */}
          <View style={styles.header}>
            <LinearGradient
              colors={theme.gradients.primary}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.headerGradient}
            >
              <Text style={styles.title}>Capture</Text>
            </LinearGradient>
            <Text style={styles.subtitle}>
              Record your thoughts, lectures, meetings, & ideas
            </Text>
          </View>

        {/* Main Content */}
        <View style={styles.mainContent}>
          {!recorderState.isRecording && !isProcessing && (
            <Animated.View
              entering={FadeIn.duration(500)}
              exiting={FadeOut.duration(300)}
              style={styles.readyState}
            >
              <GlassCard style={styles.iconCircle}>
                <Ionicons name="mic-outline" size={moderateScale(64)} color={theme.colors.accent} />
              </GlassCard>
              <Text style={styles.readyTitle}>Ready to Record</Text>
              <Text style={styles.readySubtitle}>
                Tap the button below to start
              </Text>
            </Animated.View>
          )}

          {recorderState.isRecording && (
            <Animated.View
              entering={ZoomIn.duration(300)}
              exiting={ZoomOut.duration(300)}
              style={styles.recordingState}
            >
              <Animated.View style={[styles.pulseCircle, pulseStyle]}>
                <View style={styles.innerCircle}>
                  <Ionicons name="radio" size={moderateScale(48)} color="#FF5252" />
                </View>
              </Animated.View>
              <Text style={styles.recordingText}>Recording</Text>
              <Text style={styles.duration}>{formatDuration(duration)}</Text>
            </Animated.View>
          )}

          {isProcessing && (
            <Animated.View
              entering={FadeIn.duration(500)}
              style={styles.processingState}
            >
              <View style={styles.processingCircle}>
                <ActivityIndicator size="large" color={theme.colors.primary} />
              </View>
              <Text style={styles.processingTitle}>Processing</Text>
              <Text style={styles.processingText}>{transcriptionStatus}</Text>
              <View style={styles.progressBar}>
                <Animated.View
                  style={[
                    styles.progressFill,
                    {
                      width: transcriptionStatus.includes('Transcribing') ? '66%' : 
                             transcriptionStatus.includes('Creating') ? '90%' : '33%',
                    },
                  ]}
                />
              </View>
            </Animated.View>
          )}
        </View>

        {/* Record Button */}
        {!isProcessing && (
          <View style={styles.buttonContainer}>
            <TouchableOpacity
              onPress={recorderState.isRecording ? stopRecording : startRecording}
              activeOpacity={0.8}
              style={styles.recordButton}
            >
              <Animated.View
                style={[
                  styles.recordButtonWrapper,
                  recordButtonStyle,
                ]}
              >
                <LinearGradient
                  colors={recorderState.isRecording ? [theme.colors.error, '#FF8A80'] : theme.gradients.primary}
                  style={styles.recordButtonGradient}
                >
                  <Ionicons
                    name={recorderState.isRecording ? 'stop' : 'mic'}
                    size={moderateScale(32)}
                    color="white"
                  />
                </LinearGradient>
              </Animated.View>
            </TouchableOpacity>
            
            {recorderState.isRecording && (
              <Animated.Text
                entering={FadeIn.delay(300).duration(500)}
                style={styles.tapToStop}
              >
                Tap to stop
              </Animated.Text>
            )}
          </View>
        )}

        {/* Bottom Info */}
        <View style={styles.bottomInfo}>
          {recorderState.isRecording && (
            <View style={styles.infoCard}>
              <Ionicons name="information-circle" size={fontSize(16)} color={theme.colors.primary} />
              <Text style={styles.infoText}>
                You can close the app or lock your phone - recording will continue in the background
              </Text>
            </View>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  content: {
    flex: 1,
    paddingHorizontal: spacing(24),
    justifyContent: 'space-between',
  },
  header: {
    alignItems: 'center',
    paddingTop: spacing(16),
    paddingBottom: spacing(24),
  },
  headerGradient: {
    paddingVertical: spacing(4),
    paddingHorizontal: spacing(8),
    borderRadius: theme.borderRadius.md,
  },
  title: {
    fontSize: fontSize(28),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
  },
  subtitle: {
    fontSize: fontSize(16),
    color: theme.colors.text.secondary,
    marginTop: spacing(8),
  },
  mainContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: spacing(40),
  },
  readyState: {
    alignItems: 'center',
  },
  iconCircle: {
    width: moderateScale(140),
    height: moderateScale(140),
    borderRadius: theme.borderRadius.full,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing(32),
    padding: 0,
  },
  readyTitle: {
    fontSize: theme.typography.fontSize['2xl'],
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.primary,
    marginBottom: theme.spacing.sm,
  },
  readySubtitle: {
    fontSize: theme.typography.fontSize.base,
    color: theme.colors.text.secondary,
  },
  recordingState: {
    alignItems: 'center',
  },
  pulseCircle: {
    width: moderateScale(160),
    height: moderateScale(160),
    borderRadius: theme.borderRadius.full,
    backgroundColor: `${theme.colors.error}10`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  innerCircle: {
    width: moderateScale(120),
    height: moderateScale(120),
    borderRadius: theme.borderRadius.full,
    backgroundColor: `${theme.colors.error}20`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  recordingText: {
    fontSize: theme.typography.fontSize.xl,
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.error,
    marginTop: theme.spacing['2xl'],
  },
  duration: {
    fontSize: theme.typography.fontSize['4xl'],
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
    marginTop: theme.spacing.md,
  },
  waveform: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: theme.spacing.xl,
    paddingHorizontal: theme.spacing.md,
  },
  processingState: {
    alignItems: 'center',
  },
  processingCircle: {
    width: moderateScale(120),
    height: moderateScale(120),
    borderRadius: theme.borderRadius.full,
    backgroundColor: theme.colors.surface,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing(24),
  },
  processingTitle: {
    fontSize: theme.typography.fontSize['2xl'],
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.primary,
    marginBottom: theme.spacing.sm,
  },
  processingText: {
    fontSize: theme.typography.fontSize.base,
    color: theme.colors.text.secondary,
    marginBottom: theme.spacing['2xl'],
  },
  progressBar: {
    width: responsive.width * 0.6,
    height: spacing(4),
    backgroundColor: theme.colors.surface,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: theme.colors.primary,
    borderRadius: 2,
  },
  buttonContainer: {
    alignItems: 'center',
    paddingVertical: spacing(24),
    marginBottom: spacing(20),
  },
  recordButton: {
    alignSelf: 'center',
  },
  recordButtonWrapper: {
    width: moderateScale(80),
    height: moderateScale(80),
    borderRadius: moderateScale(40),
    overflow: 'hidden',
    ...theme.shadows.glow,
  },
  recordButtonGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  tapToStop: {
    fontSize: theme.typography.fontSize.sm,
    color: theme.colors.text.secondary,
    marginTop: theme.spacing.lg,
  },
  bottomInfo: {
    paddingHorizontal: spacing(24),
    paddingBottom: spacing(16),
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(20, 20, 20, 0.4)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    padding: spacing(12),
    borderRadius: theme.borderRadius.md,
    gap: spacing(8),
  },
  infoText: {
    flex: 1,
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.text.secondary,
    lineHeight: theme.typography.fontSize.xs * theme.typography.lineHeight.relaxed,
  },
});