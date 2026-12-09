import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  AppState,
  TextInput,
  Modal,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { useBottomSpacing } from '../utils/useBottomSpacing';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import {
  useAudioRecorder,
  useAudioRecorderState,
  RecordingPresets,
  AudioModule,
  setAudioModeAsync,
  IOSOutputFormat,
  AudioQuality,
} from 'expo-audio';
import { File, Paths } from 'expo-file-system';
import { v4 as uuidv4 } from 'uuid';
import Animated, {
  FadeIn,
  FadeOut,
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
  interpolate,
  interpolateColor,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { storageService } from '../services/storage';
import { localStorageService } from '../services/localStorage';
import { contentStorage } from '../services/contentStorage';
import { syncQueue } from '../services/syncQueue';
import { authService } from '../services/auth';
import { transcriptionSettings } from '../services/transcriptionSettings';
import { storageSettings } from '../services/storageSettings';
import { transcriptionManager, TranscriptionProgress } from '../services/transcriptionManager';
import { showLongTranscriptionWarning } from '../utils/transcriptionWarning';
import AlmaAlert from '../components/AlmaAlert';
import { AlmaSpinner } from '../components/AlmaSpinner';
import { useTranscription } from '../contexts/TranscriptionContext';
import { useUploadPolicy } from '../contexts/UploadPolicyContext';
import { getUploadAction, saveUploadPolicy } from '../utils/uploadPolicyManager';

// Custom mono recording preset with high quality
const MONO_HIGH_QUALITY = {
  extension: '.m4a',
  sampleRate: 44100,
  numberOfChannels: 1, // Mono instead of stereo
  bitRate: 128000,
  android: {
    outputFormat: 'mpeg4',
    audioEncoder: 'aac',
  },
  ios: {
    outputFormat: IOSOutputFormat.MPEG4AAC,
    audioQuality: AudioQuality.MAX,
    linearPCMBitDepth: 16,
    linearPCMIsBigEndian: false,
    linearPCMIsFloat: false,
  },
  web: {
    mimeType: 'audio/webm',
    bitsPerSecond: 128000,
  },
};

export default function CaptureScreen({ navigation, route }: any) {
  const insets = useSafeAreaInsets();
  const bottomSpacing = useBottomSpacing();
  const { updateProgress, startTranscription } = useTranscription();
  const { showUploadPolicyPrompt } = useUploadPolicy();
  const autoStart = route?.params?.autoStart;
  const hasAutoStarted = useRef(false);

  // Audio recorder setup with mono preset
  const audioRecorder = useAudioRecorder(MONO_HIGH_QUALITY, (status) => {
    console.log('🎵 Recorder status callback:', status);
  });
  const recorderState = useAudioRecorderState(audioRecorder, 50);

  const [duration, setDuration] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [transcriptionStatus, setTranscriptionStatus] = useState('');
  const [transcriptionProgress, setTranscriptionProgress] = useState(0);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [hasPermission, setHasPermission] = useState(false);
  const [showSaveModal, setShowSaveModal] = useState(false);
  const [recordingName, setRecordingName] = useState('');
  const [recordingUri, setRecordingUri] = useState('');
  const [modalView, setModalView] = useState<'save' | 'confirm'>('save');
  const [showTranscriptionWarningAlert, setShowTranscriptionWarningAlert] = useState(false);
  const [transcriptionWarningCallbacks, setTranscriptionWarningCallbacks] = useState<{
    onConfirm: () => void;
    onCancel: () => void;
  } | null>(null);
  const [showDuplicateAlert, setShowDuplicateAlert] = useState(false);
  const [duplicateInfo, setDuplicateInfo] = useState<{
    contentId: string;
    existingSources: any[];
    recordingUri: string;
    recordingName: string;
    transcribeNow: boolean;
  } | null>(null);
  const [showWiFiRequiredAlert, setShowWiFiRequiredAlert] = useState(false);
  const appState = useRef(AppState.currentState);

  // Animation values
  const pulseScale = useSharedValue(1);
  const recordScale = useSharedValue(1);
  const recordingProgress = useSharedValue(0);
  const buttonInnerRadius = useSharedValue(33);
  const buttonInnerSize = useSharedValue(66);
  const infoTextProgress = useSharedValue(0);
  const infoCardOpacity = useSharedValue(0);

  // Duration timer
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (recorderState.isRecording) {
      interval = setInterval(() => {
        setDuration((prev) => prev + 1);
      }, 1000);

      // Animate to recording state
      recordingProgress.value = withTiming(1, { duration: 600, easing: Easing.inOut(Easing.ease) });
      buttonInnerRadius.value = withTiming(4, { duration: 400, easing: Easing.inOut(Easing.ease) });
      buttonInnerSize.value = withTiming(28, { duration: 400, easing: Easing.inOut(Easing.ease) });

      // Start pulse animation
      pulseScale.value = withRepeat(
        withSequence(
          withTiming(1.08, { duration: 1200, easing: Easing.inOut(Easing.ease) }),
          withTiming(1.0, { duration: 1200, easing: Easing.inOut(Easing.ease) })
        ),
        -1
      );

      // Animate info card - fade in and stay visible while recording
      infoCardOpacity.value = withSequence(
        withTiming(0, { duration: 800 }), // Delay
        withTiming(1, { duration: 400, easing: Easing.out(Easing.ease) })
      );
    } else {
      // Animate back to ready state
      recordingProgress.value = withTiming(0, { duration: 600, easing: Easing.inOut(Easing.ease) });
      buttonInnerRadius.value = withTiming(33, { duration: 400, easing: Easing.inOut(Easing.ease) });
      buttonInnerSize.value = withTiming(66, { duration: 400, easing: Easing.inOut(Easing.ease) });
      pulseScale.value = withTiming(1);
      infoCardOpacity.value = withTiming(0, { duration: 300 });
    }
    return () => clearInterval(interval);
  }, [recorderState.isRecording]);

  // Monitor app state for background recording
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (appState.current.match(/inactive|background/) && nextAppState === 'active') {
        console.log('📱 App returned to foreground');
        if (recorderState.isRecording) {
          console.log('✅ Recording is still active');
        }
      } else if (nextAppState === 'background' && recorderState.isRecording) {
        console.log('📱 App went to background, recording continues');
      }
      appState.current = nextAppState;
    });

    return () => subscription.remove();
  }, [recorderState.isRecording]);

  // Request permissions
  useEffect(() => {
    const setupRecording = async () => {
      try {
        const perm = await AudioModule.requestRecordingPermissionsAsync();
        console.log('Permission response:', perm);

        if (perm.granted) {
          setHasPermission(true);

          await setAudioModeAsync({
            allowsRecording: true,
            playsInSilentMode: true,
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

  // Cleanup transcription manager on unmount
  useEffect(() => {
    return () => {
      transcriptionManager.clearProgressCallback();
    };
  }, []);

  // Auto-start recording when navigating from quick action
  useFocusEffect(
    React.useCallback(() => {
      if (autoStart && hasPermission && !recorderState.isRecording && !hasAutoStarted.current) {
        console.log('🎙️ Auto-starting recording from quick action');
        hasAutoStarted.current = true;
        startRecording();
      }
    }, [autoStart, hasPermission, recorderState.isRecording])
  );

  // Reset hasAutoStarted when screen is unmounted or user navigates away
  useEffect(() => {
    return () => {
      hasAutoStarted.current = false;
    };
  }, []);

  const startRecording = async () => {
    if (!hasPermission) {
      Alert.alert('Permission Required', 'Microphone access is required to record audio.');
      return;
    }

    try {
      console.log('🎙️ Starting recording...');

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });

      await audioRecorder.prepareToRecordAsync();
      audioRecorder.record();

      setDuration(0);
      recordScale.value = withTiming(0.95, { duration: 100 });
    } catch (error) {
      console.error('Start recording error:', error);
      console.error('Failed to start recording:', error);
      Alert.alert('Error', 'Unable to start recording. Please try again.');
    }
  };

  const stopRecording = async () => {
    if (!recorderState.isRecording) return;

    try {
      recordScale.value = withTiming(1, { duration: 100 });

      await audioRecorder.stop();

      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });

      const uri = audioRecorder.uri;
      console.log('Recording URI:', uri);

      if (uri) {
        promptForFileName(uri);
      } else {
        console.error('No audio file was created during recording');
        Alert.alert('Error', 'Recording failed. Please try again.');
      }

      setDuration(0);
    } catch (error) {
      console.error('Stop recording error:', error);
      console.error('Failed to stop recording:', error);
      Alert.alert('Error', 'Unable to stop recording. Please try again.');
    }
  };

  const promptForFileName = (uri: string) => {
    setRecordingName(''); // Empty by default
    setRecordingUri(uri);
    setModalView('save');

    // Small delay to avoid modal presentation conflicts
    setTimeout(() => {
      setShowSaveModal(true);
    }, 100);
  };

  const handleSaveRecording = async (transcribeNow: boolean = false) => {
    const finalName = recordingName.trim() || `Recording ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;

    setShowSaveModal(false);
    await processRecording(recordingUri, finalName, transcribeNow);
    setRecordingName('');
    setRecordingUri('');
  };

  const handleCancelRecording = () => {
    console.log('🚫 Cancel button pressed, showing confirmation');
    setModalView('confirm');
  };

  const confirmCancelRecording = () => {
    setShowSaveModal(false);
    setRecordingName('');
    setRecordingUri('');
    console.log('Recording cancelled by user');
  };

  const keepRecording = () => {
    setModalView('save');
  };

  const processRecording = async (uri: string, customTitle?: string, transcribeNow: boolean = false) => {
    setIsProcessing(true);
    setTranscriptionStatus('Saving recording...');

    try {
      const file = new File(uri);

      if (!file.exists) {
        throw new Error('Recording file not found');
      }

      const userId = authService.getCurrentUserId();
      if (!userId) {
        throw new Error('You must be logged in to record');
      }

      const sourceId = uuidv4();

      const storageConfig = await storageSettings.loadSettings();
      const transcriptionConfig = await transcriptionSettings.loadSettings();


      const isEphemeralSource = transcriptionConfig.mode === 'cloud' && storageConfig.mode === 'local';

      let audioContent;
      try {
        audioContent = await localStorageService.storeAudioContent(uri);
      } catch (storageError: any) {
        const errorMsg = storageError?.message || '';
        console.log('🎵 [Capture] Storage error:', errorMsg);

        // Handle duplicate file error
        if (errorMsg.startsWith('DUPLICATE_FILE:')) {
          const parts = errorMsg.split(':');
          const contentId = parts[1];
          console.log('🎵 [Capture] Duplicate detected, contentId:', contentId);

          // Find all existing sources with this audio content ID
          let existingSources: any[] = [];
          try {
            existingSources = await localStorageService.findSourcesByAudioContentId(contentId);
            console.log('🎵 [Capture] Found existing sources:', existingSources.length);
          } catch (err) {
            console.warn('🎵 [Capture] Could not find existing sources:', err);
            existingSources = [];
          }

          const recordingName = customTitle || `Recording ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`;

          // Show duplicate alert and wait for user choice
          const duplicateData = {
            contentId,
            existingSources,
            recordingUri: uri,
            recordingName,
            transcribeNow,
          };
          console.log('🎵 [Capture] Duplicate data:', duplicateData);
          setDuplicateInfo(duplicateData);

          console.log('🎵 [Capture] Setting duplicate alert to true');
          setShowDuplicateAlert(true);
          setIsProcessing(false);
          setTranscriptionStatus('');
          return; // Wait for user to choose an option
        }

        // Re-throw other errors
        throw storageError;
      }

      const newSource = {
        id: sourceId,
        user_id: userId,
        title: customTitle || `Recording ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`,
        type: 'audio' as const,
        audio_content_id: audioContent.contentId,
        is_ephemeral: isEphemeralSource,
        created_at: new Date().toISOString(),
        last_opened_at: new Date().toISOString(),
        sync_status: 'pending' as const,
        retry_count: 0,
        audio_size: audioContent.size
      };

      await localStorageService.saveSourceMetadata(newSource);

      if (storageConfig.mode === 'cloud' && !isEphemeralSource) {
        await syncQueue.addToQueue(newSource, 3);
      }

      // Handle transcription if requested
      if (transcribeNow) {
        // Helper function to perform the actual transcription
        const performTranscription = async () => {
          setIsTranscribing(true);
          setTranscriptionStatus('Starting transcription...');
          setTranscriptionProgress(0);
          startTranscription('Audio');

          // Set up progress callback
          transcriptionManager.setProgressCallback((progress: TranscriptionProgress) => {
            setTranscriptionProgress(progress.progress * 100);
            setTranscriptionStatus(progress.message);
            // Also update the context for the global TranscriptionProgress component
            updateProgress(progress);
          });

          try {
            // Check upload policy before transcription (for cloud mode, audio always gets uploaded)
            const transcriptionConfigCheck = await transcriptionSettings.loadSettings();

            if (transcriptionConfigCheck.mode === 'cloud') {
              const audioFile = new File(uri);
              const action = await getUploadAction(audioFile.size || 0);

              if (action === 'wait-for-wifi') {
                setIsTranscribing(false);
                setIsProcessing(false);
                setTranscriptionStatus('');
                setTranscriptionProgress(0);
                setShowWiFiRequiredAlert(true);
                return;
              } else if (action === 'show-prompt') {
                return new Promise<void>((resolve) => {
                  showUploadPolicyPrompt(audioFile.size || 0, async (policy) => {
                    await saveUploadPolicy(policy);

                    if (policy === 'wifi-only') {
                      // Require WiFi for transcription
                      setIsTranscribing(false);
                      setIsProcessing(false);
                      setTranscriptionStatus('');
                      setTranscriptionProgress(0);
                      setShowWiFiRequiredAlert(true);
                      resolve();
                    } else {
                      // Proceed with transcription
                      await performActualTranscription();
                      resolve();
                    }
                  });
                });
              }
            }

            // Proceed with actual transcription
            await performActualTranscription();
          } catch (transcriptionError) {
            console.error('Transcription failed:', transcriptionError);
            transcriptionManager.clearProgressCallback();
            setIsTranscribing(false);

            // Still save the recording even if transcription fails
            setIsProcessing(false);
            setTranscriptionStatus('');
            setTranscriptionProgress(0);

            const errorMessage = transcriptionError instanceof Error ? transcriptionError.message : 'Unknown error occurred';
            Alert.alert(
              'Recording Saved',
              `Your recording was saved but transcription failed: ${errorMessage}. You can transcribe it later from the Library.`,
              [
                {
                  text: 'View in Library',
                  onPress: () => navigation.navigate('Library'),
                },
                { text: 'OK', style: 'cancel' },
              ]
            );
          }
        };

        // Helper function for the actual transcription logic
        const performActualTranscription = async () => {
          try {
            console.log('🎯 [CaptureScreen] Starting performActualTranscription');

            // Transcribe the audio
            const transcriptionResult = await transcriptionManager.transcribe(
              uri,
              sourceId,
              { ephemeral: isEphemeralSource }
            );

            console.log('🎯 [CaptureScreen] Transcription result:', {
              success: transcriptionResult.success,
              hasTranscript: !!transcriptionResult.transcript,
              transcriptLength: transcriptionResult.transcript?.length,
              error: transcriptionResult.error
            });

            transcriptionManager.clearProgressCallback();

            if (transcriptionResult.success && transcriptionResult.transcript) {
              console.log('🎯 [CaptureScreen] Saving transcript to local storage...');
              // Save transcript to the source
              const transcriptContent = await localStorageService.storeTextContent(transcriptionResult.transcript);
              console.log('🎯 [CaptureScreen] Transcript saved:', transcriptContent.contentId);

              // Update source with transcript
              const updatedSource = {
                ...newSource,
                content_id: transcriptContent.contentId,
                text_ptr: transcriptContent.contentId,
                transcription_status: 'completed' as const,
                updated_at: new Date().toISOString()
              };

              console.log('🎯 [CaptureScreen] Saving updated source metadata...');
              await localStorageService.saveSourceMetadata(updatedSource);

              // Add to sync queue if cloud storage is enabled
              if (storageConfig.mode === 'cloud') {
                console.log('🎯 [CaptureScreen] Adding to sync queue...');
                await syncQueue.addToQueue(updatedSource, 3);
              }

              console.log('🎯 [CaptureScreen] ✅ Transcription completed successfully');
              setIsTranscribing(false);
              setIsProcessing(false);
              setTranscriptionStatus('');
              setTranscriptionProgress(0);

              // Automatically navigate to Focus screen with the transcribed source
              navigation.navigate('Focus', { source: updatedSource });
            } else {
              console.error('🎯 [CaptureScreen] Transcription result invalid:', transcriptionResult);
              throw new Error(transcriptionResult.error || 'Transcription failed');
            }
          } catch (error) {
            console.error('🎯 [CaptureScreen] performActualTranscription error:', error);
            throw error;
          }
        };

        // Check which transcription mode is being used
        if (transcriptionConfig.mode === 'local') {
          // Local mode: check if we should show warning for long audio
          await showLongTranscriptionWarning({
            durationSeconds: duration,
            onConfirm: async () => {
              await performTranscription();
            },
            onCancel: () => {
              // User cancelled, just save without transcription
              setIsProcessing(false);
              setTranscriptionStatus('');
              navigation.navigate('Focus', { source: newSource });
            },
            showAlert: (callbacks) => {
              // Show AlmaAlert instead of native alert
              setTranscriptionWarningCallbacks(callbacks);
              setShowTranscriptionWarningAlert(true);
            }
          });
        } else {
          // Cloud mode: just perform transcription
          await performTranscription();
        }
      } else {
        // Just save without transcription
        setIsProcessing(false);
        setTranscriptionStatus('');

        // Automatically navigate to Focus screen with the new source
        navigation.navigate('Focus', { source: newSource });
      }

    } catch (error) {
      console.error('Failed to save recording:', error);
      transcriptionManager.clearProgressCallback();
      setIsTranscribing(false);
      setIsProcessing(false);
      setTranscriptionStatus('');
      setTranscriptionProgress(0);
      console.error('Failed to save recording:', error);
      Alert.alert('Error', 'Unable to save recording. Please try again.');
    }
  };

  const handleDuplicateCancel = () => {
    console.log('User cancelled duplicate recording');
    setShowDuplicateAlert(false);
    setDuplicateInfo(null);
    // Recording is discarded
  };

  const handleDuplicateKeepBoth = async () => {
    if (!duplicateInfo) return;

    try {
      setIsProcessing(true);
      setTranscriptionStatus('Saving recording...');

      // Recover the manifest for the duplicate file
      console.log('🎵 [Capture] Recovering duplicate file for keep both:', duplicateInfo.contentId);
      const contentDir = `${Paths.document.uri}content/`;
      const filePath = `${contentDir}${duplicateInfo.contentId}`;
      const recovered = await contentStorage.recoverDuplicateFile(duplicateInfo.contentId, filePath).catch(() => null);
      if (!recovered) {
        console.warn('🎵 [Capture] Recovery failed, but proceeding with source creation');
      }

      const userId = authService.getCurrentUserId();
      if (!userId) throw new Error('You must be logged in to record');

      const sourceId = uuidv4();
      const storageConfig = await storageSettings.loadSettings();
      const transcriptionConfig = await transcriptionSettings.loadSettings();
      const isEphemeralSource = transcriptionConfig.mode === 'cloud' && storageConfig.mode === 'local';

      const newSource = {
        id: sourceId,
        user_id: userId,
        title: duplicateInfo.recordingName,
        type: 'audio' as const,
        audio_content_id: duplicateInfo.contentId,
        is_ephemeral: isEphemeralSource,
        created_at: new Date().toISOString(),
        last_opened_at: new Date().toISOString(),
        sync_status: 'pending' as const,
        retry_count: 0,
      };

      await localStorageService.saveSourceMetadata(newSource);

      if (storageConfig.mode === 'cloud' && !isEphemeralSource) {
        await syncQueue.addToQueue(newSource, 3);
      }

      setShowDuplicateAlert(false);
      setDuplicateInfo(null);
      setIsProcessing(false);
      setTranscriptionStatus('');

      // Handle transcription if requested
      if (duplicateInfo.transcribeNow) {
        await handleTranscriptionForSource(newSource, duplicateInfo.recordingUri);
      } else {
        navigation.navigate('Focus', { source: newSource });
      }
    } catch (error) {
      console.error('Failed to save recording:', error);
      setIsProcessing(false);
      setTranscriptionStatus('');
      Alert.alert('Error', 'Unable to save recording. Please try again.');
    }
  };

  const handleTranscriptionForSource = async (source: any, recordingUri: string) => {
    try {
      setIsTranscribing(true);
      setTranscriptionStatus('Starting transcription...');
      setTranscriptionProgress(0);
      startTranscription('Audio');

      transcriptionManager.setProgressCallback((progress: TranscriptionProgress) => {
        setTranscriptionProgress(progress.progress * 100);
        setTranscriptionStatus(progress.message);
        // Also update the context for the global TranscriptionProgress component
        updateProgress(progress);
      });

      const transcriptionConfig = await transcriptionSettings.loadSettings();
      const storageConfig = await storageSettings.loadSettings();
      const isEphemeralSource = transcriptionConfig.mode === 'cloud' && storageConfig.mode === 'local';

      // Check upload policy before transcription (for cloud mode, audio always gets uploaded)
      if (transcriptionConfig.mode === 'cloud') {
        const audioFile = new File(recordingUri);
        const action = await getUploadAction(audioFile.size || 0);

        if (action === 'wait-for-wifi') {
          console.log('📡 Upload policy: waiting for WiFi');
          setIsTranscribing(false);
          setIsProcessing(false);
          setTranscriptionStatus('');
          setTranscriptionProgress(0);
          setShowWiFiRequiredAlert(true);
          return;
        } else if (action === 'show-prompt') {
          console.log('📡 Showing upload policy prompt');
          return new Promise<void>((resolve) => {
            showUploadPolicyPrompt(audioFile.size || 0, async (policy) => {
              console.log(`📡 User chose policy: ${policy}`);
              await saveUploadPolicy(policy);

              if (policy === 'wifi-only') {
                // Require WiFi for transcription
                setIsTranscribing(false);
                setIsProcessing(false);
                setTranscriptionStatus('');
                setTranscriptionProgress(0);
                setShowWiFiRequiredAlert(true);
                resolve();
              } else {
                // Proceed with transcription
                performActualTranscription().then(resolve);
              }
            });
          });
        }
      }

      // Helper function for actual transcription
      const performActualTranscription = async () => {
        const transcriptionResult = await transcriptionManager.transcribe(
          recordingUri,
          source.id,
          { ephemeral: isEphemeralSource }
        );

        transcriptionManager.clearProgressCallback();

        if (transcriptionResult.success && transcriptionResult.transcript) {
          const transcriptContent = await localStorageService.storeTextContent(transcriptionResult.transcript);

          const updatedSource = {
            ...source,
            content_id: transcriptContent.contentId,
            text_ptr: transcriptContent.contentId,
            transcription_status: 'completed' as const,
            updated_at: new Date().toISOString()
          };

          await localStorageService.saveSourceMetadata(updatedSource);

          if (storageConfig.mode === 'cloud') {
            await syncQueue.addToQueue(updatedSource, 3);
          }

          setIsTranscribing(false);
          setIsProcessing(false);
          setTranscriptionStatus('');
          setTranscriptionProgress(0);

          navigation.navigate('Focus', { source: updatedSource });
        } else {
          throw new Error(transcriptionResult.error || 'Transcription failed');
        }
      };

      // Proceed with actual transcription
      await performActualTranscription();
    } catch (transcriptionError) {
      console.error('Transcription failed:', transcriptionError);
      transcriptionManager.clearProgressCallback();
      setIsTranscribing(false);
      setIsProcessing(false);
      setTranscriptionStatus('');
      setTranscriptionProgress(0);

      const errorMessage = transcriptionError instanceof Error ? transcriptionError.message : 'Unknown error occurred';
      Alert.alert(
        'Recording Saved',
        `Your recording was saved but transcription failed: ${errorMessage}. You can transcribe it later from the Library.`,
        [
          {
            text: 'View in Library',
            onPress: () => navigation.navigate('Library'),
          },
          { text: 'OK', style: 'cancel' },
        ]
      );
    }
  };

  const formatDuration = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Animated styles
  const micContainerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  const micCircleStyle = useAnimatedStyle(() => {
    const borderColor = interpolateColor(
      recordingProgress.value,
      [0, 1],
      ['rgba(152, 221, 228, 0.25)', 'rgba(255, 59, 48, 0.5)']
    );
    const shadowOpacity = interpolate(
      recordingProgress.value,
      [0, 1],
      [0.4, 0.8]
    );
    const shadowRadius = interpolate(
      recordingProgress.value,
      [0, 1],
      [12, 25]
    );
    return {
      borderColor,
      shadowOpacity,
      shadowRadius,
    };
  });

  const micGlowRingStyle = useAnimatedStyle(() => {
    const borderColor = interpolateColor(
      recordingProgress.value,
      [0, 1],
      ['rgba(152, 221, 228, 0.2)', 'rgba(255, 59, 48, 0.4)']
    );
    const shadowColor = recordingProgress.value > 0.5 ? '#FF3B30' : '#98DDE4';
    const shadowOpacity = interpolate(
      recordingProgress.value,
      [0, 1],
      [0.6, 1]
    );
    const shadowRadius = interpolate(
      recordingProgress.value,
      [0, 1],
      [20, 35]
    );
    return {
      borderColor,
      shadowColor,
      shadowOpacity,
      shadowRadius,
    };
  });


  const recordButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: recordScale.value }],
  }));

  const recordButtonInnerStyle = useAnimatedStyle(() => ({
    width: buttonInnerSize.value,
    height: buttonInnerSize.value,
    borderRadius: buttonInnerRadius.value,
  }));


  const readyTextStyle = useAnimatedStyle(() => ({
    opacity: interpolate(recordingProgress.value, [0, 0.5, 1], [1, 0, 0]),
    transform: [
      { translateY: interpolate(recordingProgress.value, [0, 1], [0, -20]) }
    ],
  }));

  const recordingTextStyle = useAnimatedStyle(() => ({
    opacity: interpolate(recordingProgress.value, [0, 0.5, 1], [0, 0, 1]),
    transform: [
      { translateY: interpolate(recordingProgress.value, [0, 1], [20, 0]) }
    ],
  }));

  const infoCardStyle = useAnimatedStyle(() => ({
    opacity: infoCardOpacity.value,
  }));

  const infoText1Style = useAnimatedStyle(() => ({
    opacity: interpolate(infoTextProgress.value, [0, 0.5, 1], [1, 0, 0]),
  }));

  const infoText2Style = useAnimatedStyle(() => ({
    opacity: interpolate(infoTextProgress.value, [0, 0.5, 1], [0, 0, 1]),
  }));

  return (
    <View style={styles.container}>
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.content}>
          <Text style={styles.title}>Capture</Text>
          <Text style={styles.subtitle}>Voice notes, ideas & lectures</Text>

          <View style={styles.centerContent}>
            {!isProcessing && (
              <>
                {/* Mic Container with smooth transitions */}
                <Animated.View style={[styles.microphoneContainer, micContainerStyle]}>
                  {/* Outer glow ring */}
                  <Animated.View style={[styles.microphoneGlowRing, micGlowRingStyle]} />
                  
                  {/* Main circle with gradient */}
                  <Animated.View style={[styles.microphoneCircle, micCircleStyle]}>
                    <LinearGradient
                      colors={!recorderState.isRecording 
                        ? ['rgba(139, 126, 200, 0.15)', 'rgba(91, 155, 213, 0.15)', 'rgba(78, 205, 196, 0.15)']
                        : ['rgba(255, 59, 48, 0.2)', 'rgba(255, 138, 128, 0.15)', 'rgba(255, 59, 48, 0.1)']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      locations={[0, 0.5, 1]}
                      style={styles.microphoneGradient}
                    >
                      {/* Icon container with subtle shadow */}
                      <View style={styles.microphoneIconContainer}>
                        {!recorderState.isRecording ? (
                          <Animated.View
                            entering={FadeIn.duration(400)}
                            exiting={FadeOut.duration(200)}
                          >
                            <Ionicons name="mic" size={56} color="#98DDE4" style={styles.iconShadow} />
                          </Animated.View>
                        ) : (
                          <Animated.View
                            entering={FadeIn.duration(400)}
                            exiting={FadeOut.duration(200)}
                          >
                            <View style={styles.recordingIconWrapper}>
                              <Ionicons name="radio-outline" size={44} color="#FF6B6B" style={styles.iconShadow} />
                            </View>
                          </Animated.View>
                        )}
                      </View>
                    </LinearGradient>
                  </Animated.View>
                </Animated.View>


                {/* Text transitions */}
                <View style={styles.textContainer}>
                  <Animated.View style={[styles.textWrapper, readyTextStyle]}>
                    <Text style={styles.readyTitle}>Ready to record</Text>
                    <Text style={styles.readySubtitle}>Tap the button to start</Text>
                  </Animated.View>

                  <Animated.View style={[styles.textWrapper, styles.recordingTextWrapper, recordingTextStyle]}>
                    <Text style={styles.recordingText}>Recording</Text>
                    <Text style={styles.duration}>{formatDuration(duration)}</Text>
                  </Animated.View>
                </View>
              </>
            )}

            {isProcessing && (
              <Animated.View
                entering={FadeIn.duration(300)}
                style={styles.processingState}
              >
                <View style={styles.processingCircle}>
                  <AlmaSpinner size={60} color="#98DDE4" />
                </View>
                <Text style={styles.processingTitle}>
                  {isTranscribing ? 'Transcribing' : 'Processing'}
                </Text>
                <Text style={styles.processingText}>{transcriptionStatus}</Text>
                {isTranscribing && transcriptionProgress > 0 && (
                  <View style={styles.progressContainer}>
                    <View style={styles.progressBar}>
                      <View
                        style={[
                          styles.progressFill,
                          { width: `${transcriptionProgress}%` }
                        ]}
                      />
                    </View>
                    <Text style={styles.progressText}>{Math.round(transcriptionProgress)}%</Text>
                  </View>
                )}
              </Animated.View>
            )}
          </View>

          <View style={[styles.bottomControls, { paddingBottom: insets.bottom + 100 }]}>
            {!isProcessing && (
              <>
                <TouchableOpacity
                  style={styles.recordButtonContainer}
                  activeOpacity={0.9}
                  onPress={recorderState.isRecording ? stopRecording : startRecording}
                >
                  <Animated.View style={recordButtonStyle}>
                    <View style={styles.recordButtonOuter}>
                      <Animated.View style={[styles.recordButtonInner, recordButtonInnerStyle]} />
                    </View>
                  </Animated.View>
                </TouchableOpacity>

              </>
            )}
          </View>
        </View>
      </SafeAreaView>

      {/* Subtle background recording indicator */}
      {recorderState.isRecording && (
        <Animated.View style={[styles.backgroundIndicator, infoCardStyle]}>
          <View style={styles.indicatorDot} />
          <Text style={styles.indicatorText}>You can switch apps or lock phone</Text>
        </Animated.View>
      )}

      {/* Save Recording Modal */}
      <Modal
        visible={showSaveModal}
        transparent={true}
        animationType="fade"
        onRequestClose={handleCancelRecording}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
          style={styles.keyboardAvoidingView}
        >
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={handleCancelRecording}
          />
          <View style={styles.modalOverlay}>
            <Animated.View
              entering={FadeIn.duration(300)}
              style={styles.modalContentWrapper}
            >
              <BlurView
                intensity={30}
                tint="light"
                reducedTransparencyFallbackColor="rgba(255,255,255,0.2)"
                style={styles.modalContent}
              >
                {modalView === 'save' ? (
                  <>
                    <View style={styles.modalHeader}>
                      <Text style={styles.modalTitle}>Save Recording</Text>
                      <TouchableOpacity onPress={handleCancelRecording} style={styles.cancelButton}>
                        <Ionicons name="close" size={24} color="#666" />
                      </TouchableOpacity>
                    </View>

                    <View style={styles.modalBody}>
                      <Text style={styles.inputLabel}>Recording Name</Text>
                      <TextInput
                        style={styles.nameInput}
                        value={recordingName}
                        onChangeText={setRecordingName}
                        placeholder={`Recording ${new Date().toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}`}
                        placeholderTextColor="#666"
                        autoFocus={true}
                        returnKeyType="done"
                        onSubmitEditing={Keyboard.dismiss}
                      />

                      <View style={styles.actionButtons}>
                        <TouchableOpacity
                          style={[styles.actionButton, styles.saveButton]}
                          onPress={() => handleSaveRecording(false)}
                        >
                          <Text style={styles.saveButtonText}>Save without Transcription</Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[styles.actionButton, styles.transcribeButton]}
                          onPress={() => handleSaveRecording(true)}
                        >
                          <Text style={styles.transcribeButtonText}>Transcribe Now</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </>
                ) : (
                  <View style={styles.confirmContent}>
                    <Text style={styles.confirmTitle}>Discard Recording?</Text>
                    <Text style={styles.confirmMessage}>This recording will be permanently deleted.</Text>

                    <View style={styles.confirmButtons}>
                      <TouchableOpacity
                        style={styles.confirmButton}
                        onPress={keepRecording}
                      >
                        <Text style={styles.confirmButtonText}>Keep</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={[styles.confirmButton, styles.deleteButton]}
                        onPress={confirmCancelRecording}
                      >
                        <Text style={styles.deleteButtonText}>Discard</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
              </BlurView>
            </Animated.View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Transcription Warning Alert */}
      <AlmaAlert
        visible={showTranscriptionWarningAlert}
        title="Long Audio Detected"
        message="Transcription may take a couple minutes. The app needs to be open during transcription. Would you like to continue now?"
        icon="alert-circle"
        iconColor="#999999"
        onDismiss={() => setShowTranscriptionWarningAlert(false)}
        actions={[
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: () => transcriptionWarningCallbacks?.onCancel(),
          },
          {
            text: 'Continue',
            style: 'default',
            onPress: () => transcriptionWarningCallbacks?.onConfirm(),
          },
        ]}
      />

      {/* Duplicate Recording Alert */}
      <AlmaAlert
        visible={showDuplicateAlert}
        title="Duplicate Recording"
        message={duplicateInfo ? `This recording already exists:\n\n"${duplicateInfo.existingSources[0]?.title || 'Untitled'}"\n\nCreated ${duplicateInfo.existingSources[0]?.created_at ? new Date(duplicateInfo.existingSources[0].created_at).toLocaleDateString() : 'recently'}\n\nWhat would you like to do?` : 'This recording already exists. What would you like to do?'}
        icon="alert-circle"
        iconColor="#808080"
        onDismiss={() => {
          setShowDuplicateAlert(false);
          setDuplicateInfo(null);
        }}
        actions={[
          {
            text: 'Keep Both',
            style: 'default',
            onPress: handleDuplicateKeepBoth,
          },
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: handleDuplicateCancel,
          },
        ]}
      />

      <AlmaAlert
        visible={showWiFiRequiredAlert}
        title="WiFi Required"
        message="Please connect to WiFi to transcribe this audio."
        icon="wifi-outline"
        iconColor="#98DDE4"
        onDismiss={() => setShowWiFiRequiredAlert(false)}
        actions={[
          {
            text: 'OK',
            style: 'cancel',
            onPress: () => setShowWiFiRequiredAlert(false),
          },
        ]}
      />

    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  safeArea: {
    flex: 1,
  },
  content: {
    flex: 1,
    paddingHorizontal: 24,
  },
  title: {
    fontSize: 32,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
    marginTop: 40,
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 16,
    color: '#666666',
    fontWeight: '400',
    textAlign: 'center',
    marginBottom: 40,
  },
  centerContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  microphoneContainer: {
    width: 180,
    height: 180,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 30,
  },
  microphoneGlowRing: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 20,
    elevation: 10,
  },
  microphoneCircle: {
    width: 150,
    height: 150,
    borderRadius: 75,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
    borderWidth: 2,
    borderColor: 'rgba(152, 221, 228, 0.25)',
    backgroundColor: 'rgba(15, 15, 15, 0.95)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 12,
    elevation: 8,
  },
  microphoneGradient: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    justifyContent: 'center',
    alignItems: 'center',
  },
  microphoneIconContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 80,
    height: 80,
    borderRadius: 40,
  },
  iconShadow: {
    textShadowColor: 'rgba(152, 221, 228, 0.4)',
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 12,
  },
  recordingIconWrapper: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  textContainer: {
    height: 80,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 20,
  },
  textWrapper: {
    position: 'absolute',
    alignItems: 'center',
  },
  recordingTextWrapper: {
    position: 'absolute',
  },
  readyTitle: {
    fontSize: 24,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 8,
    textAlign: 'center',
  },
  readySubtitle: {
    fontSize: 16,
    color: '#666666',
    fontWeight: '400',
    textAlign: 'center',
  },
  recordingText: {
    fontSize: 24,
    fontWeight: '600',
    color: '#FF3B30',
    marginBottom: 8,
    textAlign: 'center',
  },
  duration: {
    fontSize: 36,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  processingState: {
    alignItems: 'center',
  },
  processingCircle: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(20, 20, 20, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 24,
  },
  processingTitle: {
    fontSize: 24,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  processingText: {
    fontSize: 16,
    color: '#666666',
    textAlign: 'center',
    marginBottom: 16,
  },
  progressContainer: {
    alignItems: 'center',
    width: 200,
  },
  progressBar: {
    width: 180,
    height: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 2,
    marginBottom: 8,
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#98DDE4',
    borderRadius: 2,
  },
  progressText: {
    fontSize: 12,
    color: '#98DDE4',
    fontWeight: '600',
  },
  bottomControls: {
    alignItems: 'center',
  },
  recordButtonContainer: {
    width: 84,
    height: 84,
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#FF3B30',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.8,
    shadowRadius: 30,
    elevation: 8,
  },
  recordButtonOuter: {
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 3,
    borderColor: 'rgba(255, 59, 48, 0.5)',
    backgroundColor: 'rgba(255, 59, 48, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  recordButtonInner: {
    backgroundColor: '#FF3B30',
  },
  backgroundIndicator: {
    position: 'absolute',
    top: 60,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 59, 48, 0.15)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    gap: 6,
  },
  indicatorDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#FF3B30',
  },
  indicatorText: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '500',
    letterSpacing: 0.3,
  },

  // Modal styles
  keyboardAvoidingView: {
    flex: 1,
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    position: 'absolute',
    width: '100%',
    height: '100%',
  },
  modalContentWrapper: {
    borderRadius: 20,
    overflow: 'hidden',
    maxHeight: '70%',
    width: '85%',
    marginHorizontal: 'auto',
    zIndex: 1,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  modalContent: {
    paddingBottom: 24,
    borderRadius: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 24,
    paddingVertical: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  cancelButton: {
    padding: 4,
  },
  modalBody: {
    paddingHorizontal: 24,
    paddingTop: 16,
  },
  inputLabel: {
    fontSize: 16,
    color: '#CCCCCC',
    marginBottom: 8,
    fontWeight: '500',
  },
  nameInput: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#FFFFFF',
    marginBottom: 24,
  },
  actionButtons: {
    gap: 12,
  },
  actionButton: {
    paddingVertical: 16,
    borderRadius: 12,
    alignItems: 'center',
  },
  saveButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  transcribeButton: {
    backgroundColor: '#98DDE4',
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  transcribeButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000000',
  },

  // Confirmation content styles
  confirmContent: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    paddingBottom: 8,
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
  },
  confirmTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 8,
  },
  confirmMessage: {
    fontSize: 14,
    color: '#999999',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  confirmButtons: {
    flexDirection: 'row',
    gap: 12,
  },
  confirmButton: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  deleteButton: {
    backgroundColor: 'rgba(255, 59, 48, 0.15)',
    borderColor: 'rgba(255, 59, 48, 0.3)',
  },
  confirmButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  deleteButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FF3B30',
  },
});