import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  Alert,
  Linking,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import type { AudioSource, AudioPlayer as ExpoAudioPlayer, AudioStatus } from 'expo-audio';

import { transcriptionSettings, TranscriptionMode, WhisperModelSize } from '../services/transcriptionSettings';
import { storageSettings, StorageMode } from '../services/storageSettings';
import { ttsSettings, TTSMode, TTSVoice, IOSVoice, VoiceQuality, KNOWN_HIGH_QUALITY_VOICES } from '../services/ttsSettings';
import { networkSettings, UploadPolicy } from '../services/networkSettings';
import { localStorageService } from '../services/localStorage';
import { syncQueue } from '../services/syncQueue';
import { whisperService, ModelDownloadProgress } from '../services/whisperService';
import { AlmaSpinner } from '../components/AlmaSpinner';
import { authService } from '../services/auth';
import { DeleteAccountModal } from '../components/DeleteAccountModal';
import { useCredits } from '../contexts/CreditContext';
import { useRevenueCat } from '../contexts/RevenueCatContext';
import { RevenueCatPaywall } from '../components/RevenueCatPaywall';
import { CustomerCenter } from '../components/CustomerCenter';
import { RewardedAdRefill } from '../components/RewardedAdRefill';
import { SimpleUsageDashboard } from '../components/SimpleUsageDashboard';

const voicePreviewSources: Record<TTSVoice, AudioSource | null> = {
  af_heart: require('../../assets/audio/voice-previews/sophia.mp3'),
  'af_heart+am_michael': require('../../assets/audio/voice-previews/alex.mp3'),
  ios_samantha: null,
  ios_alex: null,
  ios_noa: null,
};

const voicePreviewFileHints: Record<TTSVoice, string> = {
  af_heart: 'assets/audio/voice-previews/sophia.mp3',
  'af_heart+am_michael': 'assets/audio/voice-previews/alex.mp3',
  ios_samantha: '',
  ios_alex: '',
  ios_noa: '',
};

const voiceLabels: Record<TTSVoice, string> = {
  af_heart: 'Sophia',
  'af_heart+am_michael': 'Alex',
  ios_samantha: 'Samantha',
  ios_alex: 'Alex',
  ios_noa: 'Noa',
};

export default function SettingsScreen({ navigation }: any) {
  const { usage, loading: creditsLoading, watchAd, refreshUsage } = useCredits();
  const [transcriptionMode, setTranscriptionMode] = useState<TranscriptionMode>('local');
  const [loading, setLoading] = useState(true);
  const [storageMode, setStorageMode] = useState<StorageMode>('cloud');
  const [whisperModelSize, setWhisperModelSize] = useState<WhisperModelSize>('openai_whisper-small.en');
  const [originalModelSize, setOriginalModelSize] = useState<WhisperModelSize>('openai_whisper-small.en');
  const [isModelDownloaded, setIsModelDownloaded] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);
  const [modelChanged, setModelChanged] = useState(false);
  const [initialWhisperModelSize, setInitialWhisperModelSize] = useState<WhisperModelSize | null>(null);
  const [ttsMode, setTtsMode] = useState<TTSMode>('local');
  const [ttsVoice, setTtsVoice] = useState<TTSVoice>('af_heart');
  const [uploadPolicy, setUploadPolicy] = useState<UploadPolicy>('ask-me');
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const previewPlayerRef = useRef<ExpoAudioPlayer | null>(null);
  const previewPlayerSubscriptionRef = useRef<{ remove: () => void } | null>(null);
  const [previewingVoice, setPreviewingVoice] = useState<TTSVoice | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(false);
  const [iOSVoices, setIOSVoices] = useState<IOSVoice[]>([]);
  const [voicesWithStatus, setVoicesWithStatus] = useState<(IOSVoice & { isDownloaded: boolean })[]>([]);
  const [showVoiceDropdown, setShowVoiceDropdown] = useState(false);
  const [playingVoiceId, setPlayingVoiceId] = useState<string | null>(null);
  const [isWatchingAd, setIsWatchingAd] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const [showCustomerCenter, setShowCustomerCenter] = useState(false);
  const [showDeleteAccountModal, setShowDeleteAccountModal] = useState(false);
  const { isPlus, loading: subscriptionLoading } = useRevenueCat();

  useEffect(() => {
    loadSettings();
  }, []);

  // Refresh stats and credits every time the settings screen is focused
  useFocusEffect(
    React.useCallback(() => {
      refreshUsage();
    }, [refreshUsage])
  );

  const loadSettings = async () => {
    try {
      const settings = await transcriptionSettings.loadSettings();
      // Always force local transcription mode and save it
      await transcriptionSettings.setMode('local');
      setTranscriptionMode('local');
      const currentModelSize = settings.whisperModelSize || 'openai_whisper-small.en';
      setWhisperModelSize(currentModelSize);
      setOriginalModelSize(currentModelSize);
      setInitialWhisperModelSize(currentModelSize);

      const isDownloaded = await whisperService.isModelDownloaded(currentModelSize);
      setIsModelDownloaded(isDownloaded);

      const storageConfig = await storageSettings.loadSettings();
      setStorageMode(storageConfig.mode);

      const ttsConfig = await ttsSettings.loadSettings();
      // Always force local mode
      setTtsMode('local');
      if (ttsConfig.mode !== 'local') {
        await ttsSettings.setMode('local');
      }
      setTtsVoice(ttsConfig.voice);

      const networkConfig = await networkSettings.loadSettings();
      setUploadPolicy(networkConfig.uploadPolicy);

      // Detect available iOS voices
      try {
        const { NativeModules } = require('react-native');
        const TtsModule = NativeModules.TextToSpeech;
        const allVoices = (await TtsModule.voices()) as IOSVoice[];
        setIOSVoices(allVoices);

        // Get all known high-quality voices with download status
        const voicesWithDownloadStatus = ttsSettings.getAllHighQualityVoices(allVoices);
        setVoicesWithStatus(voicesWithDownloadStatus);

        const downloadedCount = voicesWithDownloadStatus.filter((v) => v.isDownloaded).length;
        console.log('🎵 [Settings] Loaded iOS voices');
        console.log('🎵 [Settings] High-quality voices downloaded:', downloadedCount, '/ 6');

        // Auto-select best available high-quality voice
        const downloadedVoices = allVoices.filter(
          (v) => v.quality === VoiceQuality.PREMIUM || v.quality === VoiceQuality.ENHANCED
        );
        if (downloadedVoices.length > 0 && ttsVoice === 'af_heart') {
          const bestVoice = ttsSettings.getBestHighQualityVoice(allVoices);
          if (bestVoice) {
            console.log('🎵 [Settings] Auto-selecting best voice:', bestVoice.name);
            setTtsVoice(bestVoice.id);
            await ttsSettings.setVoice(bestVoice.id);
          }
        }
      } catch (error) {
        console.warn('⚠️ [Settings] Could not detect available voices:', error);
      }
    } catch (error) {
      console.error('Failed to load settings:', error);
    } finally {
      setLoading(false);
    }
  };

  // COMMENTED OUT: Cloud transcription support
  // This handler is kept for future re-enabling if needed
  /*
  const handleTranscriptionModeChange = async (mode: TranscriptionMode) => {
    try {
      setTranscriptionMode(mode);
      await transcriptionSettings.setMode(mode);
    } catch (error) {
      console.error('Failed to update transcription mode:', error);
    }
  };
  */

  // Always use local transcription
  const handleTranscriptionModeChange = async (mode: TranscriptionMode) => {
    try {
      // Force local mode always
      const localMode: TranscriptionMode = 'local';
      setTranscriptionMode(localMode);
      await transcriptionSettings.setMode(localMode);
    } catch (error) {
      console.error('Failed to update transcription mode:', error);
    }
  };

  const handleStorageModeChange = async (mode: StorageMode) => {
    try {
      setStorageMode(mode);
      await storageSettings.setMode(mode);
      if (mode === 'cloud') {
        try {
          const groups = await localStorageService.listAllGroups();
          for (const g of groups) {
            if (g.id && typeof g.id === 'string' && g.id.startsWith('temp_')) {
              await localStorageService.deleteLocalGroup(g.id);
            }
          }
          await syncQueue.reinitializeForCloudMode();
        } catch (cleanupError) {
          console.warn('Failed to cleanup temp groups or reinitialize sync queue:', cleanupError);
        }
      }
    } catch (error) {
      console.error('Failed to update storage mode:', error);
    }
  };

  const handleTTSModeChange = async (mode: TTSMode) => {
    try {
      setTtsMode(mode);
      await ttsSettings.setMode(mode);

      // Auto-switch voice based on mode
      let defaultVoice: TTSVoice;
      if (mode === 'cloud') {
        defaultVoice = 'af_heart'; // Sophia for cloud
      } else {
        defaultVoice = 'samantha_fallback'; // Samantha for local
      }
      setTtsVoice(defaultVoice);
      await ttsSettings.setVoice(defaultVoice);
    } catch (error) {
      console.error('Failed to update TTS mode:', error);
    }
  };

  const handleTTSVoiceChange = async (voice: TTSVoice) => {
    try {
      setTtsVoice(voice);
      await ttsSettings.setVoice(voice);
    } catch (error) {
      console.error('Failed to update TTS voice:', error);
    }
  };

  const handleUploadPolicyChange = async (policy: UploadPolicy) => {
    try {
      setUploadPolicy(policy);
      await networkSettings.setUploadPolicy(policy);
    } catch (error) {
      console.error('Failed to update upload policy:', error);
    }
  };

  const ensurePreviewPlayer = () => {
    if (previewPlayerRef.current) {
      return previewPlayerRef.current;
    }

    const player = createAudioPlayer(null, 200);
    previewPlayerRef.current = player;

    previewPlayerSubscriptionRef.current = player.addListener(
      'playbackStatusUpdate',
      (status: AudioStatus) => {
        if (!status.isLoaded) {
          setIsPreviewLoading(true);
          return;
        }

        setIsPreviewLoading(status.isBuffering);

        if (status.didJustFinish) {
          setPreviewingVoice(null);
          player.seekTo(0).catch(() => {});
        }
      }
    );

    return player;
  };

  const stopPreviewPlayback = async () => {
    const player = previewPlayerRef.current;
    if (player) {
      try {
        player.pause();
        await player.seekTo(0);
      } catch (error) {
        console.error('Failed to stop preview playback:', error);
      }
    }
    setPreviewingVoice(null);
    setIsPreviewLoading(false);
  };

  useEffect(() => {
    return () => {
      previewPlayerSubscriptionRef.current?.remove?.();
      previewPlayerSubscriptionRef.current = null;

      previewPlayerRef.current?.remove?.();
      previewPlayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (previewingVoice && previewingVoice !== ttsVoice) {
      void stopPreviewPlayback();
    }
  }, [ttsVoice, previewingVoice]);

  const handlePreviewVoice = async (voice: TTSVoice) => {
    if (previewingVoice === voice) {
      await stopPreviewPlayback();
      return;
    }

    const source = voicePreviewSources[voice];
    const voiceName = voiceLabels[voice];
    if (!source) {
      const hint = voicePreviewFileHints[voice];
      Alert.alert(
        'Preview unavailable',
        `Add the ${voiceName} preview audio to ${hint} and update voicePreviewSources.`
      );
      return;
    }

    setIsPreviewLoading(true);

    try {
      await setAudioModeAsync({
        allowsRecording: false,
        shouldPlayInBackground: false,
        playsInSilentMode: true,
        interruptionMode: 'mixWithOthers',
        interruptionModeAndroid: 'duckOthers',
        shouldRouteThroughEarpiece: false,
      });

      const player = ensurePreviewPlayer();
      player.replace(source);
      setPreviewingVoice(voice);
      player.play();
    } catch (error) {
      console.error('Failed to play voice preview:', error);
      Alert.alert('Playback error', 'Unable to play the voice preview.');
      setPreviewingVoice(null);
      setIsPreviewLoading(false);
    }
  };

  const currentVoiceLabel = voiceLabels[ttsVoice];
  const hasPreviewSource = voicePreviewSources[ttsVoice] !== null;
  const isPreviewingCurrentVoice = previewingVoice === ttsVoice;

  const getModelDisplayName = (size: WhisperModelSize): string => {
    switch (size) {
      case 'openai_whisper-tiny.en':
        return 'Tiny';
      case 'openai_whisper-base.en':
        return 'Base';
      case 'openai_whisper-small':
        return 'Small';
      case 'openai_whisper-small.en':
        return 'Small';
      case 'openai_whisper-large-v3-v20240930_547MB':
        return 'Large v3';
      default:
        return 'Unknown';
    }
  };

  const getModelFullLabel = (size: WhisperModelSize): string => {
    switch (size) {
      case 'openai_whisper-tiny.en':
        return 'Tiny (English)';
      case 'openai_whisper-base.en':
        return 'Base (English)';
      case 'openai_whisper-small':
        return 'Small (Multilingual)';
      case 'openai_whisper-small.en':
        return 'Small (English)';
      case 'openai_whisper-large-v3-v20240930_547MB':
        return 'Large v3 (Multilingual)';
      default:
        return 'Unknown';
    }
  };

  const handleWhisperModelSizeChange = async (size: WhisperModelSize) => {
    try {
      setWhisperModelSize(size);
      await transcriptionSettings.setWhisperModelSize(size);

      setModelChanged(initialWhisperModelSize !== null && size !== initialWhisperModelSize);

      const isDownloaded = await whisperService.isModelDownloaded(size);
      setIsModelDownloaded(isDownloaded);
    } catch (error) {
      console.error('Failed to update whisper model size:', error);
    }
  };

  const handleModelDownload = async () => {
    if (isDownloading) return;

    setIsDownloading(true);

    whisperService.setModelDownloadCallback((progress: ModelDownloadProgress) => {
      if (progress.status === 'complete') {
        setIsModelDownloaded(true);
        setIsDownloading(false);
        whisperService.clearCallbacks();
      } else if (progress.status === 'failed') {
        setIsDownloading(false);
        whisperService.clearCallbacks();
      }
    });

    try {
      await whisperService.downloadModel(whisperModelSize);
    } catch (error) {
      console.error('Failed to download model:', error);
      setIsDownloading(false);
      whisperService.clearCallbacks();
    }
  };

  const handleModelDelete = async () => {
    try {
      console.log(`🗑️ [SettingsScreen] Deleting model: ${whisperModelSize}`);
      const success = await whisperService.deleteModel(whisperModelSize);
      if (success) {
        console.log('✅ [SettingsScreen] Model deleted successfully');
        setIsModelDownloaded(false);
      } else {
        console.log('❌ [SettingsScreen] Model deletion failed');
      }
    } catch (error) {
      console.error('❌ [SettingsScreen] Failed to delete model:', error);
      Alert.alert('Error', 'Failed to delete the model. Please try again.');
    }
  };

  if (loading) {
    return (
      <SafeAreaView style={styles.container}>
        <View style={styles.loadingContainer}>
          <AlmaSpinner size={50} color="#98DDE4" />
          <Text style={styles.loadingText}>Loading settings...</Text>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <Animated.View entering={FadeInDown.delay(100)} style={styles.headerContainer}>
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Settings</Text>
            <Text style={styles.headerSubtitle}>Configure your Alma experience</Text>
          </View>
        </Animated.View>

        {/* Subscription Section */}
        <Animated.View entering={FadeInDown.delay(150)} style={styles.section}>
          <LinearGradient
            colors={['rgba(169, 243, 255, 0.2)', 'rgba(169, 243, 255, 0.1)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.sectionBorder}
          >
            <View style={styles.sectionInner}>
              <View style={styles.sectionHeader}>
                <Ionicons name="star-outline" size={20} color="#A9F3FF" />
                <Text style={styles.sectionTitle}>Subscription</Text>
              </View>

              {subscriptionLoading ? (
                <View style={styles.creditLoadingContainer}>
                  <AlmaSpinner size={24} color="#A9F3FF" />
                </View>
              ) : (
                <>
                  <View style={styles.creditRow}>
                    <Text style={styles.creditLabel}>Status</Text>
                    <View style={styles.tierBadge}>
                      <Text style={[styles.tierText, isPlus && styles.tierTextPlus]}>
                        {isPlus ? 'Plus Member' : 'Free Tier'}
                      </Text>
                    </View>
                  </View>

                  {isPlus ? (
                    <TouchableOpacity
                      style={styles.manageButton}
                      onPress={() => setShowCustomerCenter(true)}
                    >
                      <Ionicons name="settings-outline" size={20} color="#A9F3FF" />
                      <Text style={styles.manageButtonText}>Manage Subscription</Text>
                    </TouchableOpacity>
                  ) : (
                    <TouchableOpacity
                      style={styles.upgradeButton}
                      onPress={() => setShowPaywall(true)}
                    >
                      <Ionicons name="arrow-up-circle-outline" size={20} color="#000" />
                      <Text style={styles.upgradeButtonText}>Upgrade to Plus</Text>
                    </TouchableOpacity>
                  )}

                  <View style={styles.creditInfoRow}>
                    <Text style={styles.creditInfoText}>
                      {isPlus
                        ? 'Unlimited access to all features'
                        : 'Unlock longer podcasts, unlimited notes, practice, and no ads'}
                    </Text>
                  </View>
                </>
              )}

              <View style={styles.sectionFogOverlay} pointerEvents="none" />
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Usage Dashboard */}
        <Animated.View entering={FadeInDown.delay(225)} style={styles.section}>
          <LinearGradient
            colors={['rgba(152, 221, 228, 0.2)', 'rgba(152, 221, 228, 0.1)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.sectionBorder}
          >
            <View style={styles.sectionInner}>
              <View style={styles.sectionHeader}>
                <Ionicons name="stats-chart-outline" size={20} color="#98DDE4" />
                <Text style={styles.sectionTitle}>Usage</Text>
              </View>

              <SimpleUsageDashboard />

              <RewardedAdRefill
                onRefillComplete={() => {
                  refreshUsage();
                }}
              />

              <View style={styles.sectionFogOverlay} pointerEvents="none" />
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Text-to-Speech Voices */}
        {/*
          DEV NOTE: To re-enable cloud TTS mode selection:
          1. Uncomment the "TTS Mode Toggle" section below
          2. Wrap the local voices section in: {ttsMode === 'local' && ( ... )}
          3. Uncomment the "Cloud Voice Selection" section
          4. Remove the force-local logic in loadSettings() (lines 95-99)
          5. The handleTTSModeChange function is already available (lines 169-186)
        */}
        <Animated.View entering={FadeInDown.delay(300)} style={styles.section}>
          <LinearGradient
            colors={['rgba(152, 221, 228, 0.2)', 'rgba(152, 221, 228, 0.1)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.sectionBorder}
          >
            <View style={styles.sectionInner}>
              <View style={styles.sectionHeader}>
                <Ionicons name="volume-high-outline" size={20} color="#98DDE4" />
                <Text style={styles.sectionTitle}>Text-to-Speech Voices</Text>
              </View>

              {/* TTS Mode Toggle - COMMENTED OUT FOR LOCAL-ONLY MODE */}
              {/*
              <View style={styles.settingRow}>
                <Text style={styles.settingLabel}>Mode</Text>
                <Text style={styles.settingDescription}>
                  Choose between cloud AI voices or local system voices
                </Text>
              </View>

              <View style={styles.modeContainer}>
                <TouchableOpacity
                  style={[
                    styles.modeButton,
                    ttsMode === 'cloud' && styles.modeButtonActive
                  ]}
                  onPress={() => handleTTSModeChange('cloud')}
                >
                  <Ionicons
                    name="cloud-outline"
                    size={16}
                    color={ttsMode === 'cloud' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.5)'}
                  />
                  <Text style={[
                    styles.modeButtonText,
                    ttsMode === 'cloud' && styles.modeButtonTextActive
                  ]}>
                    Cloud
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modeButton,
                    ttsMode === 'local' && styles.modeButtonActive
                  ]}
                  onPress={() => handleTTSModeChange('local')}
                >
                  <Ionicons
                    name="phone-portrait-outline"
                    size={16}
                    color={ttsMode === 'local' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.5)'}
                  />
                  <Text style={[
                    styles.modeButtonText,
                    ttsMode === 'local' && styles.modeButtonTextActive
                  ]}>
                    Local
                  </Text>
                </TouchableOpacity>
              </View>
              */}

              {/* Cloud Voice Selection - COMMENTED OUT FOR LOCAL-ONLY MODE */}
              {/*
              {ttsMode === 'cloud' && (
                <>
                  <View style={[styles.settingRow, styles.settingRowNoBorder, styles.settingRowWithAction]}>
                    <View style={styles.settingRowText}>
                      <Text style={styles.settingLabel}>Voice</Text>
                      <Text style={styles.settingDescription}>
                        Select voice for cloud TTS
                      </Text>
                    </View>
                    <TouchableOpacity
                      style={[
                        styles.previewButton,
                        isPreviewingCurrentVoice && styles.previewButtonActive,
                        !hasPreviewSource && styles.previewButtonDisabled,
                      ]}
                      activeOpacity={0.65}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      onPress={() => handlePreviewVoice(ttsVoice)}
                      disabled={!hasPreviewSource}
                      accessibilityRole="button"
                      accessibilityLabel={`Preview the ${currentVoiceLabel} voice`}
                    >
                      {isPreviewLoading ? (
                        <AlmaSpinner size={18} color="#98DDE4" />
                      ) : (
                        <Ionicons
                          name={isPreviewingCurrentVoice ? 'stop-outline' : 'play-outline'}
                          size={20}
                          color="#98DDE4"
                        />
                      )}
                    </TouchableOpacity>
                  </View>

                  <View style={styles.modeContainer}>
                    <TouchableOpacity
                      style={[
                        styles.modeButton,
                        ttsVoice === 'af_heart' && styles.modeButtonActive
                      ]}
                      onPress={() => handleTTSVoiceChange('af_heart')}
                    >
                      <Text style={[
                        styles.modeButtonText,
                        ttsVoice === 'af_heart' && styles.modeButtonTextActive
                      ]}>
                        Sophia
                      </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.modeButton,
                        ttsVoice === 'af_heart+am_michael' && styles.modeButtonActive
                      ]}
                      onPress={() => handleTTSVoiceChange('af_heart+am_michael')}
                    >
                      <Text style={[
                        styles.modeButtonText,
                         ttsVoice === 'af_heart+am_michael' && styles.modeButtonTextActive
                      ]}>
                        Alex
                      </Text>
                    </TouchableOpacity>
                  </View>
                </>
              )}
              */}

              {/* Local Voice Selection - ACTIVE */}
              {/* To make this conditional on local mode, wrap in: {ttsMode === 'local' && ( ... )} */}
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, gap: 12 }}>
                <Text style={[styles.settingDescription, { flex: 1 }]}>
                  Choose your preferred voice
                </Text>
                <TouchableOpacity
                  style={[
                    styles.previewButton,
                    playingVoiceId === ttsVoice && styles.previewButtonActive
                  ]}
                  activeOpacity={0.65}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  onPress={async () => {
                    try {
                      const { NativeModules } = require('react-native');
                      const Tts = NativeModules.TextToSpeech;

                      setPlayingVoiceId(ttsVoice);
                      const iosVoiceId = ttsSettings.getIOSVoiceId(ttsVoice);

                      if (iosVoiceId) {
                        await Tts.speak('This is a sample voice preview', {
                          iosVoiceId: iosVoiceId,
                          rate: 0.5,
                        });
                      }

                      setTimeout(() => setPlayingVoiceId(null), 3000);
                    } catch (error) {
                      console.error('Failed to play voice sample:', error);
                      setPlayingVoiceId(null);
                    }
                  }}
                >
                  <Ionicons
                    name={playingVoiceId === ttsVoice ? 'stop-outline' : 'play-outline'}
                    size={20}
                    color="#98DDE4"
                  />
                </TouchableOpacity>
              </View>

              <View style={styles.voiceContainer}>
                {voicesWithStatus.length === 0 ? (
                  <Text style={{ color: '#FFFFFF', padding: 16, textAlign: 'center' }}>
                    No voices loaded. Check logs for details.
                  </Text>
                ) : (
                  [
                    ...voicesWithStatus,
                    { id: 'samantha_fallback', name: 'Samantha', language: 'en-US', quality: VoiceQuality.DEFAULT, qualityName: 'default', isDownloaded: true }
                  ].map((voice) => (
                  <TouchableOpacity
                    key={voice.id}
                    style={[
                      styles.voiceButton,
                      ttsVoice === voice.id && styles.voiceButtonActive,
                      !voice.isDownloaded && styles.voiceButtonDisabled
                    ]}
                    onPress={() => {
                      if (voice.isDownloaded) {
                        handleTTSVoiceChange(voice.id);
                      } else {
                        Alert.alert(
                          `${voice.name} - Download Required`,
                          `This voice is not downloaded yet.\n\n` +
                          'To download it:\n\n' +
                          '1. Go to Settings\n' +
                          '2. Go to Accessibility\n' +
                          '3. Tap Read & Speak\n' +
                          '4. Tap Voices\n' +
                          '5. Select English\n' +
                          '6. Tap Voices\n' +
                          '7. Find and download ' + voice.name + '\n\n' +
                          '(Voices are 100MB+ each)',
                          [
                            { text: 'Open Settings', onPress: () => Linking.openSettings() },
                            { text: 'Cancel', style: 'cancel' }
                          ]
                        );
                      }
                    }}
                  >
                    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                      <Text
                        style={[
                          styles.voiceButtonText,
                          ttsVoice === voice.id && styles.voiceButtonTextActive,
                          !voice.isDownloaded && styles.voiceButtonTextDisabled
                        ]}
                      >
                        {voice.name}
                      </Text>
                      {!voice.isDownloaded && (
                        <Ionicons name="alert-circle" size={14} color="rgba(255, 255, 255, 0.5)" />
                      )}
                    </View>
                  </TouchableOpacity>
                  ))
                )}
              </View>

              <View style={styles.sectionFogOverlay} pointerEvents="none" />
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Storage Settings */}
        <Animated.View entering={FadeInDown.delay(350)} style={styles.section}>
          <LinearGradient
            colors={['rgba(152, 221, 228, 0.2)', 'rgba(152, 221, 228, 0.1)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.sectionBorder}
          >
            <View style={styles.sectionInner}>
              <View style={styles.sectionHeader}>
                <Ionicons name="server-outline" size={20} color="#98DDE4" />
                <Text style={styles.sectionTitle}>Storage</Text>
              </View>

              <View style={styles.settingRow}>
                <Text style={styles.settingLabel}>Storage Mode</Text>
                <Text style={styles.settingDescription}>
                  Choose where your data is stored
                </Text>
              </View>

              <View style={styles.modeContainer}>
                <TouchableOpacity
                  style={[
                    styles.modeButton,
                    storageMode === 'cloud' && styles.modeButtonActive
                  ]}
                  onPress={() => handleStorageModeChange('cloud')}
                >
                  <Ionicons
                    name="cloud-outline"
                    size={16}
                    color={storageMode === 'cloud' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.5)'}
                  />
                  <Text style={[
                    styles.modeButtonText,
                    storageMode === 'cloud' && styles.modeButtonTextActive
                  ]}>
                    Cloud
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modeButton,
                    storageMode === 'local' && styles.modeButtonActive
                  ]}
                  onPress={() => handleStorageModeChange('local')}
                >
                  <Ionicons
                    name="phone-portrait-outline"
                    size={16}
                    color={storageMode === 'local' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.5)'}
                  />
                  <Text style={[
                    styles.modeButtonText,
                    storageMode === 'local' && styles.modeButtonTextActive
                  ]}>
                    Local
                  </Text>
                </TouchableOpacity>
              </View>

              <View style={styles.sectionFogOverlay} pointerEvents="none" />
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Upload Policy Settings - Only show if transcription or storage is cloud */}
        {(transcriptionMode === 'cloud' || storageMode === 'cloud') && (
          <Animated.View entering={FadeInDown.delay(375)} style={styles.section}>
            <LinearGradient
              colors={['rgba(152, 221, 228, 0.2)', 'rgba(152, 221, 228, 0.1)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.sectionBorder}
            >
              <View style={styles.sectionInner}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="wifi-outline" size={20} color="#98DDE4" />
                  <Text style={styles.sectionTitle}>Cellular Upload</Text>
                </View>

                <View style={styles.settingRow}>
                  <View style={styles.settingLabelContainer}>
                    <Text style={styles.settingLabel}>Upload Policy</Text>
                    <Text style={styles.settingDescription}>
                      Choose what happens when uploading large files on cellular
                    </Text>
                  </View>
                </View>

                <TouchableOpacity
                  style={styles.policyOption}
                  onPress={() => handleUploadPolicyChange('cellular-allowed')}
                >
                  <View style={[styles.radio, uploadPolicy === 'cellular-allowed' && styles.radioActive]}>
                    {uploadPolicy === 'cellular-allowed' && <View style={styles.radioDot} />}
                  </View>
                  <Text style={styles.policyLabel}>Allow Cellular</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.policyOption}
                  onPress={() => handleUploadPolicyChange('wifi-only')}
                >
                  <View style={[styles.radio, uploadPolicy === 'wifi-only' && styles.radioActive]}>
                    {uploadPolicy === 'wifi-only' && <View style={styles.radioDot} />}
                  </View>
                  <Text style={styles.policyLabel}>WiFi Only</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.policyOption}
                  onPress={() => handleUploadPolicyChange('ask-me')}
                >
                  <View style={[styles.radio, uploadPolicy === 'ask-me' && styles.radioActive]}>
                    {uploadPolicy === 'ask-me' && <View style={styles.radioDot} />}
                  </View>
                  <Text style={styles.policyLabel}>Ask Each Time</Text>
                </TouchableOpacity>

                <View style={styles.sectionFogOverlay} pointerEvents="none" />
              </View>
            </LinearGradient>
          </Animated.View>
        )}

        {/* Transcription Settings */}
        <Animated.View entering={FadeInDown.delay(400)} style={styles.section}>
          <LinearGradient
            colors={['rgba(152, 221, 228, 0.2)', 'rgba(152, 221, 228, 0.1)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.sectionBorder}
          >
            <View style={styles.sectionInner}>
              <View style={styles.sectionHeader}>
                <Ionicons name="mic-outline" size={20} color="#98DDE4" />
                <Text style={styles.sectionTitle}>Transcription</Text>
              </View>

              <View style={styles.settingRow}>
                <Text style={styles.settingDescription}>
                  Speech recognition settings
                </Text>
              </View>

              {/* COMMENTED OUT: Cloud/Local transcription mode selection - always using local now */}
              {/*
              <View style={styles.modeContainer}>
                <TouchableOpacity
                  style={[
                    styles.modeButton,
                    transcriptionMode === 'cloud' && styles.modeButtonActive
                  ]}
                  onPress={() => handleTranscriptionModeChange('cloud')}
                >
                  <Ionicons
                    name="cloud-outline"
                    size={16}
                    color={transcriptionMode === 'cloud' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.5)'}
                  />
                  <Text style={[
                    styles.modeButtonText,
                    transcriptionMode === 'cloud' && styles.modeButtonTextActive
                  ]}>
                    Cloud
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.modeButton,
                    transcriptionMode === 'local' && styles.modeButtonActive
                  ]}
                  onPress={() => handleTranscriptionModeChange('local')}
                >
                  <Ionicons
                    name="phone-portrait-outline"
                    size={16}
                    color={transcriptionMode === 'local' ? '#FFFFFF' : 'rgba(255, 255, 255, 0.5)'}
                  />
                  <Text style={[
                    styles.modeButtonText,
                    transcriptionMode === 'local' && styles.modeButtonTextActive
                  ]}>
                    Local
                  </Text>
                </TouchableOpacity>
              </View>
              */}

              {transcriptionMode === 'local' && (
                <>
                  {/* Advanced Settings Dropdown */}
                  <TouchableOpacity
                    style={styles.advancedToggleRow}
                    onPress={() => setShowAdvancedSettings(prev => !prev)}
                  >
                    <Text style={styles.settingLabel}>Advanced Settings</Text>
                    <Ionicons
                      name={showAdvancedSettings ? 'chevron-up' : 'chevron-down'}
                      size={16}
                      color="#FFFFFF"
                    />
                  </TouchableOpacity>

                  {showAdvancedSettings && (
                    <>
                      {/* Quality Level Settings */}
                      <View style={[styles.settingRow, styles.settingRowNoBorder]}>
                        <Text style={styles.settingLabel}>Quality Level</Text>
                        <Text style={styles.settingDescription}>
                          Higher quality is more accurate but slower
                        </Text>
                      </View>

                      <View style={styles.modelSizeContainer}>
                        <TouchableOpacity
                          style={[
                            styles.modelSizeButton,
                            whisperModelSize === 'openai_whisper-tiny.en' && styles.modelSizeButtonActive
                          ]}
                          onPress={() => handleWhisperModelSizeChange('openai_whisper-tiny.en')}
                        >
                          <Text style={[
                            styles.modelSizeButtonText,
                            whisperModelSize === 'openai_whisper-tiny.en' && styles.modelSizeButtonTextActive
                          ]}>
                            Tiny
                          </Text>
                          <Text style={[
                            styles.modelSizeSubtext,
                            whisperModelSize === 'openai_whisper-tiny.en' && styles.modelSizeSubtextActive
                          ]}>
                            39M • EN
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.modelSizeButton,
                            whisperModelSize === 'openai_whisper-base.en' && styles.modelSizeButtonActive
                          ]}
                          onPress={() => handleWhisperModelSizeChange('openai_whisper-base.en')}
                        >
                          <Text style={[
                            styles.modelSizeButtonText,
                            whisperModelSize === 'openai_whisper-base.en' && styles.modelSizeButtonTextActive
                          ]}>
                            Base
                          </Text>
                          <Text style={[
                            styles.modelSizeSubtext,
                            whisperModelSize === 'openai_whisper-base.en' && styles.modelSizeSubtextActive
                          ]}>
                            74M • EN
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.modelSizeButton,
                            whisperModelSize === 'openai_whisper-small' && styles.modelSizeButtonActive
                          ]}
                          onPress={() => handleWhisperModelSizeChange('openai_whisper-small')}
                        >
                          <Text style={[
                            styles.modelSizeButtonText,
                            whisperModelSize === 'openai_whisper-small' && styles.modelSizeButtonTextActive
                          ]}>
                            Small
                          </Text>
                          <Text style={[
                            styles.modelSizeSubtext,
                            whisperModelSize === 'openai_whisper-small' && styles.modelSizeSubtextActive
                          ]}>
                            244M • Multi
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.modelSizeButton,
                            whisperModelSize === 'openai_whisper-small.en' && styles.modelSizeButtonActive
                          ]}
                          onPress={() => handleWhisperModelSizeChange('openai_whisper-small.en')}
                        >
                          <Text style={[
                            styles.modelSizeButtonText,
                            whisperModelSize === 'openai_whisper-small.en' && styles.modelSizeButtonTextActive
                          ]}>
                            Small
                          </Text>
                          <Text style={[
                            styles.modelSizeSubtext,
                            whisperModelSize === 'openai_whisper-small.en' && styles.modelSizeSubtextActive
                          ]}>
                            244M • EN
                          </Text>
                        </TouchableOpacity>

                        <TouchableOpacity
                          style={[
                            styles.modelSizeButton,
                            whisperModelSize === 'openai_whisper-large-v3-v20240930_547MB' && styles.modelSizeButtonActive
                          ]}
                          onPress={() => handleWhisperModelSizeChange('openai_whisper-large-v3-v20240930_547MB')}
                        >
                          <Text style={[
                            styles.modelSizeButtonText,
                            whisperModelSize === 'openai_whisper-large-v3-v20240930_547MB' && styles.modelSizeButtonTextActive
                          ]}>
                            Large
                          </Text>
                          <Text style={[
                            styles.modelSizeSubtext,
                            whisperModelSize === 'openai_whisper-large-v3-v20240930_547MB' && styles.modelSizeSubtextActive
                          ]}>
                            547M • Multi
                          </Text>
                        </TouchableOpacity>
                      </View>

                      <View style={[styles.settingRow, styles.modelInfoRow]}>
                    <View style={styles.modelInfo}>
                      <Text style={styles.modelInfoLabel}>
                        {getModelFullLabel(whisperModelSize)}
                      </Text>
                      <Text style={styles.modelInfoStatus}>
                        {whisperService.getFormattedModelSize(whisperModelSize)} •
                        {isModelDownloaded ? ' Ready' : ' Not Ready'}
                      </Text>
                    </View>
                    <View style={styles.modelButtonContainer}>
                      {!isModelDownloaded ? (
                        <TouchableOpacity
                          style={[styles.modelActionButton, isDownloading && styles.modelActionButtonDisabled]}
                          onPress={handleModelDownload}
                          disabled={isDownloading}
                        >
                          {isDownloading ? (
                            <AlmaSpinner size={14} color="#98DDE4" />
                          ) : (
                            <Ionicons
                              name="download-outline"
                              size={14}
                              color="#FFFFFF"
                            />
                          )}
                          <Text style={[styles.modelActionButtonText, isDownloading && styles.modelActionButtonTextDisabled]}>
                            {isDownloading ? 'Setting up...' : 'Setup'}
                          </Text>
                        </TouchableOpacity>
                      ) : (
                        <TouchableOpacity
                          style={[styles.modelDeleteButton, isDownloading && styles.modelActionButtonDisabled]}
                          onPress={() => {
                            Alert.alert(
                              'Remove Engine',
                              `Are you sure you want to remove the ${getModelDisplayName(whisperModelSize)} transcription engine? This cannot be undone.`,
                              [
                                { text: 'Cancel', style: 'cancel' },
                                { text: 'Remove', style: 'destructive', onPress: handleModelDelete },
                              ]
                            );
                          }}
                          disabled={isDownloading}
                        >
                          <Ionicons
                            name="trash-outline"
                            size={14}
                            color={isDownloading ? 'rgba(255, 107, 107, 0.4)' : '#FF6B6B'}
                          />
                          <Text style={[styles.modelDeleteButtonText, isDownloading && styles.modelActionButtonTextDisabled]}>Remove</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>

                      {modelChanged && (
                        <View style={styles.modelChangeNotice}>
                          <Ionicons name="information-circle-outline" size={14} color="#98DDE4" />
                          <Text style={styles.modelChangeNoticeText}>
                            Close the app completely and reopen to apply changes
                          </Text>
                        </View>
                      )}
                    </>
                  )}
                </>
              )}

              <View style={styles.sectionFogOverlay} pointerEvents="none" />
            </View>
          </LinearGradient>
        </Animated.View>

        {/* Info Section - HIDDEN FOR NOW */}
        {/*
        <Animated.View entering={FadeInDown.delay(400)} style={styles.section}>
          <LinearGradient
            colors={['rgba(152, 221, 228, 0.2)', 'rgba(152, 221, 228, 0.1)']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.sectionBorder}
          >
            <View style={styles.sectionInner}>
              <View style={styles.sectionHeader}>
                <Ionicons name="information-circle-outline" size={20} color="#98DDE4" />
                <Text style={styles.sectionTitle}>About</Text>
              </View>

              <View style={styles.infoRow}>
                <Text style={styles.infoText}>
                  Alma uses cloud-based transcription for high-quality speech-to-text processing.
                  Your audio is processed securely and transcripts are delivered quickly.
                </Text>
              </View>

              <View style={styles.sectionFogOverlay} pointerEvents="none" />
            </View>
          </LinearGradient>
        </Animated.View>
        */}

        {/* Logout Button */}
        <Animated.View entering={FadeInDown.delay(375)} style={styles.section}>
          <TouchableOpacity
            style={styles.logoutButton}
            onPress={() => {
              Alert.alert(
                'Sign Out',
                'Are you sure you want to sign out?',
                [
                  { text: 'Cancel', style: 'cancel' },
                  {
                    text: 'Sign Out',
                    style: 'destructive',
                    onPress: async () => {
                      try {
                        await authService.logout();
                      } catch (error) {
                        console.error('Failed to sign out:', error);
                        Alert.alert('Error', 'Failed to sign out. Please try again.');
                      }
                    },
                  },
                ]
              );
            }}
            activeOpacity={0.8}
          >
            <Ionicons name="log-out-outline" size={20} color="#FF6B6B" />
            <Text style={styles.logoutButtonText}>Sign Out</Text>
          </TouchableOpacity>
        </Animated.View>

        {/* Legal Links - Compact */}
        <View style={styles.legalLinksContainer}>
          <TouchableOpacity
            onPress={() => Linking.openURL('https://almaapp.xyz/privacy-policy')}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={styles.legalLinkTextCompact}>Privacy Policy</Text>
          </TouchableOpacity>
          <Text style={styles.legalSeparator}>•</Text>
          <TouchableOpacity
            onPress={() => Linking.openURL('https://almaapp.xyz/terms-of-service')}
            activeOpacity={0.7}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Text style={styles.legalLinkTextCompact}>Terms of Service</Text>
          </TouchableOpacity>
        </View>

        {/* Delete Account Link - Subtle text at bottom */}
        <View style={styles.deleteAccountContainer}>
          <TouchableOpacity
            onPress={() => setShowDeleteAccountModal(true)}
            activeOpacity={0.6}
            hitSlop={{ top: 15, bottom: 15, left: 15, right: 15 }}
          >
            <Text style={styles.deleteAccountLink}>Delete Account</Text>
          </TouchableOpacity>
        </View>

        <View style={{ height: 80 }} />
      </ScrollView>

      {/* Paywall Modal */}
      <RevenueCatPaywall
        visible={showPaywall}
        onClose={() => setShowPaywall(false)}
        onPurchaseSuccess={() => {
          setShowPaywall(false);
          Alert.alert('Welcome to Plus!', 'You now have unlimited access to all features.');
        }}
      />

      {/* Customer Center Modal */}
      <CustomerCenter
        visible={showCustomerCenter}
        onClose={() => setShowCustomerCenter(false)}
      />

      {/* Delete Account Modal */}
      <DeleteAccountModal
        visible={showDeleteAccountModal}
        onClose={() => setShowDeleteAccountModal(false)}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    fontSize: 16,
    color: '#999',
    marginTop: 16,
    fontWeight: '500',
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingBottom: 140,
  },
  headerContainer: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 24,
  },
  header: {
    paddingHorizontal: 4,
    paddingVertical: 8,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 4,
    letterSpacing: 0.3,
  },
  headerSubtitle: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.5)',
    fontWeight: '400',
  },
  section: {
    marginHorizontal: 16,
    marginBottom: 16,
  },
  sectionBorder: {
    borderRadius: 16,
    padding: 1.5,
  },
  sectionInner: {
    position: 'relative',
    backgroundColor: '#000000',
    borderRadius: 14.5,
    padding: 16,
    overflow: 'hidden',
  },
  sectionFogOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    pointerEvents: 'none',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 8,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  settingRow: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
    marginBottom: 12,
  },
  settingRowNoBorder: {
    borderBottomWidth: 0,
    marginBottom: 8,
  },
  settingRowWithAction: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  settingRowText: {
    flex: 1,
  },
  previewButton: {
    padding: 4,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewButtonActive: {
    opacity: 0.75,
  },
  previewButtonDisabled: {
    opacity: 0.4,
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  settingDescription: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
    lineHeight: 16,
  },
  modeContainer: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 12,
  },
  modeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    gap: 6,
  },
  modeButtonActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderColor: 'rgba(152, 221, 228, 0.5)',
  },
  modeButtonText: {
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.5)',
  },
  modeButtonTextActive: {
    color: '#FFFFFF',
  },
  advancedToggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.05)',
    marginBottom: 12,
  },
  modelSizeContainer: {
    flexDirection: 'column',
    gap: 8,
    marginBottom: 12,
  },
  modelSizeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    width: '100%',
  },
  modelSizeButtonActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderColor: 'rgba(152, 221, 228, 0.5)',
  },
  modelSizeButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.5)',
  },
  modelSizeButtonTextActive: {
    color: '#FFFFFF',
  },
  modelSizeSubtext: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.4)',
    fontWeight: '500',
  },
  modelSizeSubtextActive: {
    color: 'rgba(255, 255, 255, 0.7)',
  },
  modelInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  modelInfo: {
    flex: 1,
    marginRight: 12,
  },
  modelInfoLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  modelInfoStatus: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  modelButtonContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  modelActionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    gap: 4,
  },
  modelActionButtonDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  modelActionButtonText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  modelActionButtonTextDisabled: {
    color: 'rgba(255, 255, 255, 0.4)',
  },
  modelDeleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.3)',
    gap: 4,
  },
  modelDeleteButtonText: {
    fontSize: 12,
    fontWeight: '500',
    color: '#FF6B6B',
  },
  modelChangeNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(152, 221, 228, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
    marginTop: 12,
  },
  modelChangeNoticeText: {
    flex: 1,
    fontSize: 12,
    color: '#98DDE4',
    fontWeight: '500',
  },
  creditLoadingContainer: {
    paddingVertical: 24,
    alignItems: 'center',
  },
  creditRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  creditLabel: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '500',
  },
  creditValue: {
    fontSize: 16,
    color: '#98DDE4',
    fontWeight: '600',
  },
  watchAdButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    marginTop: 16,
    marginBottom: 12,
  },
  watchAdButtonDisabled: {
    opacity: 0.5,
  },
  watchAdButtonText: {
    fontSize: 14,
    color: '#98DDE4',
    fontWeight: '600',
  },
  watchAdButtonTextDisabled: {
    color: '#666',
  },
  tierBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(152, 221, 228, 0.2)',
  },
  tierText: {
    fontSize: 14,
    color: '#98DDE4',
    fontWeight: '600',
  },
  tierTextPlus: {
    color: '#A9F3FF',
  },
  upgradeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#A9F3FF',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginTop: 12,
  },
  upgradeButtonText: {
    fontSize: 14,
    color: '#000',
    fontWeight: '700',
  },
  manageButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(169, 243, 255, 0.15)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    marginTop: 12,
    borderWidth: 1,
    borderColor: 'rgba(169, 243, 255, 0.3)',
  },
  manageButtonText: {
    fontSize: 14,
    color: '#A9F3FF',
    fontWeight: '600',
  },
  creditInfoRow: {
    paddingVertical: 8,
    marginTop: 4,
  },
  creditInfoText: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
    lineHeight: 18,
    textAlign: 'center',
  },
  infoRow: {
    paddingVertical: 8,
  },
  infoText: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.6)',
    lineHeight: 20,
  },
  policyOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  radioActive: {
    borderColor: '#98DDE4',
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
  },
  radioDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#98DDE4',
  },
  policyLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  voiceContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  voiceButton: {
    flex: 1,
    minWidth: '45%',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(152, 221, 228, 0.08)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
  },
  voiceButtonActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderColor: '#98DDE4',
  },
  voiceButtonDisabled: {
    opacity: 0.5,
  },
  voiceButtonText: {
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.7)',
    textAlign: 'center',
  },
  voiceButtonTextActive: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  voiceButtonTextDisabled: {
    color: 'rgba(255, 255, 255, 0.4)',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 20,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.3)',
    gap: 8,
  },
  logoutButtonText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FF6B6B',
  },
  deleteAccountContainer: {
    alignItems: 'center',
    paddingVertical: 24,
    marginTop: 16,
  },
  deleteAccountLink: {
    fontSize: 13,
    color: 'rgba(255, 107, 107, 0.8)',
    textDecorationLine: 'underline',
  },
  legalLinksContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 8,
    marginHorizontal: 16,
    marginBottom: 12,
  },
  legalLinkTextCompact: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.6)',
    textDecorationLine: 'underline',
  },
  legalSeparator: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.3)',
  },
});
