import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  TextInput,
  Alert,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Source, isApiError } from '../types';
import { api, ImageData } from '../services/api';
import { supabase } from '../config/supabase';
import { storageService } from '../services/storage';
import { showCompressionAlert } from '../utils/compressionAlert';
import AlmaInlineNotice from './AlmaInlineNotice';
import { AlmaSpinner } from './AlmaSpinner';
import * as FileSystem from 'expo-file-system';
import { loadPhotosAsBase64 } from '../services/imageLoader';
import { useUsageTracking } from '../contexts/UsageTrackingContext';
import { AdModal } from './AdModal';

interface PodcastDrawerProps {
  source: Source;
  visible: boolean;
  onClose: () => void;
  content?: string; // Pre-loaded content to avoid re-fetching
  onUpgradePress?: () => void;
}

interface PodcastSegment {
  label: string;
  summary: string;
  suggestedPaths: string[];
  estSeconds: number;
  speakerStyle?: 'host_intro' | 'expert_explain' | 'dialogue' | 'host_transition' | 'expert_deep_dive';
  focusPaths?: string[];
  detailLevel?: 'brief' | 'standard' | 'in-depth';
  guidance?: string;
}

interface ScriptLine {
  speaker: 'host' | 'expert';
  voice: string | string[];
  text: string;
  estSeconds: number;
  segmentIndex: number;
  style: string;
}

// Helper: return only the first sentence of a paragraph
const getFirstSentence = (text: string | undefined): string => {
  if (!text) return '';
  const match = text.match(/[^.!?\n]+[.!?]/);
  return match ? match[0].trim() : text.split('\n')[0] || text;
};

type PodcastLength = 'short' | 'medium' | 'long';
type SpeakingStyle = 'neutral' | 'teacher' | 'storyteller';
type DetailLevel = 'brief' | 'standard' | 'in-depth';

export default function PodcastDrawer({ source, visible, onClose, content, onUpgradePress }: PodcastDrawerProps) {
  const { checkFeatureUsage, usage, refreshUsage } = useUsageTracking();
  const isFreeUser = usage?.tier === 'free';
  const [length, setLength] = useState<PodcastLength>(isFreeUser ? 'short' : 'medium');
  const [speakingStyle, setSpeakingStyle] = useState<SpeakingStyle>('neutral');
  const [globalGuidance, setGlobalGuidance] = useState<string>('');
  const [segments, setSegments] = useState<PodcastSegment[]>([]);
  const [editingSegment, setEditingSegment] = useState<number | null>(null);
  const [scriptLines, setScriptLines] = useState<ScriptLine[]>([]);
  const [loading, setLoading] = useState(false);
  const [generatingAudio, setGeneratingAudio] = useState(false);
  const [podcastAudio, setPodcastAudio] = useState<string | null>(null);
  const [showContentPrepNotice, setShowContentPrepNotice] = useState(false);
  const [contentPrepMessage, setContentPrepMessage] = useState('');
  const noticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sourceImages, setSourceImages] = useState<ImageData[]>([]);
  const [showAdModal, setShowAdModal] = useState(false);
  const [adModalMessage, setAdModalMessage] = useState<string>();
  const pendingPodcastRetry = useRef<() => void>();

  useEffect(() => {
    return () => {
      if (noticeTimeoutRef.current) {
        clearTimeout(noticeTimeoutRef.current);
      }
    };
  }, []);

  // Load images if photo source and drawer is visible
  useEffect(() => {
    const loadImages = async () => {
      if (visible && source.type === 'photo' && source.photo_content_ids && source.photo_content_ids.length > 0) {
        try {
          const images = await loadPhotosAsBase64(source.photo_content_ids);
          setSourceImages(images);
        } catch (error) {
          console.error('Error loading photo images:', error);
        }
      }
    };
    loadImages();
  }, [visible, source.id, source.type, source.photo_content_ids]);

  const triggerContentPrepNotice = (message: string) => {
    setContentPrepMessage(message);
    setShowContentPrepNotice(true);

    if (noticeTimeoutRef.current) {
      clearTimeout(noticeTimeoutRef.current);
    }

    const duration = 5000 + Math.floor(Math.random() * 5001);
    noticeTimeoutRef.current = setTimeout(() => {
      setShowContentPrepNotice(false);
      noticeTimeoutRef.current = null;
    }, duration);
  };
  const [sourceContent, setSourceContent] = useState<string>('');
  const [outlineId, setOutlineId] = useState<string | null>(null);
  const [contentLoading, setContentLoading] = useState(false);

  // New job-based state
  const [outlineApproved, setOutlineApproved] = useState(false);
  const [podcastJob, setPodcastJob] = useState<{ id: string; status: string } | null>(null);
  const [jobProgress, setJobProgress] = useState<string>('');

  // Load source content on-demand (when user initiates outline generation)
  const loadSourceContentOnDemand = async (): Promise<string | null> => {
    if (sourceContent) {
      console.log('✅ [PODCAST] Content already loaded, skipping reload');
      return sourceContent;
    }

    if (!source) {
      Alert.alert('Error', 'No source available');
      return null;
    }

    // If content is already provided, use it directly
    if (content) {
      console.log('📥 [PODCAST] Using pre-provided content');
      setSourceContent(content);
      return content;
    }

    // For photo sources, return empty string since podcast will use images
    if (source.type === 'photo') {
      console.log('📥 [PODCAST] Photo source detected, using images for podcast');
      setSourceContent('');
      return '';
    }

    setContentLoading(true);
    try {
      // Use getContentForAI() to load compressed content automatically
      console.log('📥 [PODCAST] Loading AI-optimized content for:', source.id);
      const loadedContent = await storageService.getContentForAI(source.id, () => {
        // Show preparation notice when initial processing starts
        showCompressionAlert({
          showAlert: triggerContentPrepNotice,
          onConfirm: () => {}
        });
      });
      setSourceContent(loadedContent);
      console.log(`✅ [PODCAST] Content loaded successfully (${loadedContent.length} chars)`);
      return loadedContent;
    } catch (error) {
      console.error('Failed to load source content for podcast:', error);
      Alert.alert('Error', 'Failed to load content. Please try again.');
      setSourceContent('');
      return null;
    } finally {
      setContentLoading(false);
    }
  };

  // Don't render if source is not available
  if (!visible || !source) return null;

  const getLengthDuration = (length: PodcastLength): number => {
    switch (length) {
      case 'short': return 5;
      case 'medium': return 15;
      case 'long': return 30;
      default: return 15;
    }
  };

  const generateOutline = async () => {
    setLoading(true);
    try {
      // Load and compress content first (on-demand)
      const loadedContent = await loadSourceContentOnDemand();
      if (loadedContent === null) {
        Alert.alert('Error', 'Failed to load content. Please try again.');
        return;
      }

      console.log('🎙️ [PODCAST] Generating outline with compressed content (size: ' + loadedContent.length + ' chars)');
      const duration = getLengthDuration(length);
      // Pass images if this is a photo source
      const result = source.type === 'photo' && sourceImages.length > 0
        ? await api.podcastOutline(source.id, duration, [], [], loadedContent, sourceImages)
        : await api.podcastOutline(source.id, duration, [], [], loadedContent);

      if (!isApiError(result)) {
        console.log(`✅ [PODCAST] Outline generated with ${result.segments?.length || 0} segments`);
        setSegments(result.segments || []);
      } else {
        console.error('Podcast outline generation failed:', result.error);

        // Check if it's an insufficient_credits error
        if (result.error === 'insufficient_credits' || result.error?.includes('insufficient_credits')) {
          // Store retry function
          pendingPodcastRetry.current = generateOutline;

          // Store the custom error message from backend
          setAdModalMessage(result.message);

          // Show ad modal
          setShowAdModal(true);
          setLoading(false);
        } else {
          Alert.alert('Error', 'Unable to create podcast outline. Please try again.');
        }
      }
    } catch (error) {
      console.error('Outline generation error:', error);
      Alert.alert('Error', 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const approveOutline = async () => {
    if (!segments || segments.length === 0) {
      Alert.alert('Error', 'Please generate an outline first');
      return;
    }

    // Prevent duplicate clicks while loading
    if (loading || outlineApproved) {
      return;
    }

    setLoading(true);
    try {
      // Ensure content is loaded
      let contentToUse = sourceContent;
      if (contentToUse === null || contentToUse === undefined) {
        const loadedContent = await loadSourceContentOnDemand();
        if (loadedContent === null) {
          Alert.alert('Error', 'Failed to load content. Please try again.');
          return;
        }
        contentToUse = loadedContent;
      }

      console.log('🎙️ [PODCAST] Creating podcast job with compressed content (size: ' + contentToUse.length + ' chars)');

      // Prepare outline data for job processing
      const segmentsWithStyles = segments.map(segment => ({
        ...segment,
        speakerStyle: getSpeakerStyleDescription(segment.speakerStyle),
        detailLevel: getDetailLevelDescription(segment.detailLevel)
      }));

      const outlineData = {
        outlineId: outlineId || 'temp-outline-' + Date.now(),
        sourceId: source.id,
        segments: segmentsWithStyles,
        sourceContent: contentToUse,
        speakingStyle,
        globalGuidance,
        durationMinutes: getLengthDuration(length),
        ...(source.type === 'photo' && sourceImages.length > 0 && { images: sourceImages })
      };

      // Check podcast limit before creating
      const check = checkFeatureUsage('podcast');
      if (!check.allowed) {
        Alert.alert(
          'Podcast Limit Reached',
          `You've reached your podcast limit (${check.limit}/month). Upgrade to Plus for unlimited podcasts.`
        );
        return;
      }

      // Create podcast job
      const result = await api.createPodcastJob(
        source.id,
        source.title || 'Podcast',
        outlineData
      );

      if (!isApiError(result)) {
        console.log('✅ [PODCAST] Podcast job created successfully');
        // Close drawer immediately after starting generation
        onClose();
      } else {
        console.error('Failed to create podcast job:', result.error);
        Alert.alert('Error', 'Unable to start podcast generation. Please try again.');
      }
    } catch (error) {
      console.error('Podcast job creation error:', error);
      Alert.alert('Error', 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const pollJobStatus = async (podcastId: string, sourceId: string) => {
    try {
      const result = await api.pollPodcastStatus(
        podcastId,
        (status, progress) => {
          setPodcastJob(prev => prev ? { ...prev, status } : null);
          setJobProgress(progress || '');
        },
        60, // maxAttempts (default)
        sourceId // Pass sourceId for cleanup
      );

      if (!isApiError(result)) {
        // Job completed successfully
        setPodcastAudio(result.audio_url || null);

        // Update source record with podcast audio filename
        if (result.audio_url) {
          const { error: updateError } = await supabase
            .from('sources')
            .update({ audio_content_id: result.audio_url })
            .eq('id', source.id);

          if (updateError) {
            console.error('Error updating source with podcast audio:', updateError);
          } else {
            console.log('✅ Updated source with podcast audio filename:', result.audio_url);
          }

          // Auto-close the drawer after successful generation
          setTimeout(() => {
            onClose();
          }, 2000);
        }
      } else {
        console.error('Podcast generation failed:', result.error);
        Alert.alert('Error', result.error || 'Podcast generation failed');
      }
    } catch (error) {
      console.error('Polling error:', error);
      Alert.alert('Error', 'Failed to track podcast progress');
    }
  };

  // This function is no longer needed - audio generation happens automatically in the job queue
  // Keeping it for potential manual retry functionality
  const retryGeneration = async () => {
    if (!podcastJob) return;

    setLoading(true);
    try {
      // Reset job status and restart polling
      setPodcastJob({ ...podcastJob, status: 'pending' });
      setJobProgress('Restarting podcast generation...');
      await pollJobStatus(podcastJob.id, source.id);
    } catch (error) {
      console.error('Retry failed:', error);
      Alert.alert('Error', 'Failed to retry podcast generation');
    } finally {
      setLoading(false);
    }
  };


  const getDetailLevelDescription = (level: string | undefined): string => {
    const descriptions = {
      'brief': 'brief: Provide quick overview, highlights only, condensed coverage',
      'standard': 'standard: Balanced coverage with good detail (default approach)',
      'in-depth': 'in-depth: Comprehensive exploration with examples and thorough explanations'
    };
    return descriptions[level as keyof typeof descriptions] || descriptions['standard'];
  };

  const getSpeakerStyleDescription = (style: string | undefined): string => {
    const descriptions = {
      'host_intro': 'host_intro: Host introduces topic warmly, sets context',
      'expert_explain': 'expert_explain: Expert provides clear, accessible explanations',
      'dialogue': 'dialogue: Natural back-and-forth with questions, responses, follow-ups',
      'host_transition': 'host_transition: Host smoothly bridges to next topic',
      'expert_deep_dive': 'expert_deep_dive: Expert goes deeper into technical details'
    };
    return descriptions[style as keyof typeof descriptions] || descriptions['dialogue'];
  };

  const updateSegment = (index: number, field: string, value: any) => {
    const newSegments = [...segments];
    newSegments[index] = { ...newSegments[index], [field]: value };
    setSegments(newSegments);
  };

  const renderSegment = (segment: PodcastSegment, index: number) => {
    const isEditing = editingSegment === index;

    return (
      <View key={index} style={styles.segment}>
        <TouchableOpacity
          style={styles.segmentHeader}
          onPress={() => setEditingSegment(isEditing ? null : index)}
        >
          <Text style={styles.segmentLabel} numberOfLines={0}>{segment.label}</Text>
          <Text style={styles.segmentDuration}>
            ~{Math.round(segment.estSeconds / 60)}min
          </Text>
          <Ionicons
            name={isEditing ? 'chevron-up' : 'chevron-down'}
            size={20}
            color="#7dc2c7"
          />
        </TouchableOpacity>

        {isEditing && (
          <View style={styles.segmentEdit}>
            {/* Summary */}
            <View style={styles.summarySection}>
              <Text style={styles.editLabel}>Summary</Text>
              <Text style={styles.summaryText}>{getFirstSentence(segment.summary)}</Text>
            </View>

            {/* Detail Level Selector */}
            <View style={styles.detailLevelSection}>
              <Text style={styles.editLabel}>Detail Level</Text>
              <View style={styles.detailLevelContainer}>
                {[
                  {
                    key: 'brief' as DetailLevel,
                    label: 'Brief',
                    description: 'Provide quick overview, highlights only, condensed coverage'
                  },
                  {
                    key: 'standard' as DetailLevel,
                    label: 'Standard',
                    description: 'Balanced coverage with good detail (default approach)'
                  },
                  {
                    key: 'in-depth' as DetailLevel,
                    label: 'In-depth',
                    description: 'Comprehensive exploration with examples and thorough explanations'
                  }
                ].map((option) => (
                  <TouchableOpacity
                    key={option.key}
                    style={[
                      styles.detailLevelOption,
                      (segment.detailLevel || 'standard') === option.key && styles.detailLevelOptionActive,
                    ]}
                    onPress={() => updateSegment(index, 'detailLevel', option.key)}
                  >
                    <Text style={[
                      styles.detailLevelLabel,
                      (segment.detailLevel || 'standard') === option.key && styles.detailLevelLabelActive,
                    ]}>
                      {option.label}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>
            </View>

            {/* Notes */}
            <View style={styles.notesSection}>
              <Text style={styles.editLabel}>Notes</Text>
              <TextInput
                style={styles.notesInput}
                placeholder="Focus on specific topics, examples, or coverage adjustments..."
                placeholderTextColor="#666"
                value={segment.guidance || ''}
                onChangeText={(text) => updateSegment(index, 'guidance', text)}
                multiline
                textAlignVertical="top"
              />
            </View>
          </View>
        )}
      </View>
    );
  };

  return (
    <View style={styles.overlay}>
      <BlurView
        intensity={30}
        tint="dark"
        reducedTransparencyFallbackColor="rgba(0,0,0,0.2)"
        style={styles.card}
      >
          {/* Subtle iridescent sheen overlay */}
          <LinearGradient
            colors={[
              'rgba(152, 221, 228, 0.06)', // teal
              'rgba(180, 160, 255, 0.04)', // lavender
              'rgba(255, 255, 255, 0.02)'
            ]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            pointerEvents="none"
            style={styles.iridescentOverlay}
          />
          <View style={styles.header}>
            <Text style={styles.title}>Podcast Generator</Text>
            <TouchableOpacity onPress={onClose}>
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </TouchableOpacity>
          </View>

          <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
            {podcastAudio ? (
              <View style={styles.audioContainer}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="checkmark-circle-outline" size={14} color="#7dc2c7" />
                  <Text style={[styles.sectionTitle, { color: '#7dc2c7' }]}>Podcast Generated Successfully!</Text>
                </View>

                <View style={styles.completionMessage}>
                  <Ionicons name="checkmark-circle" size={24} color="#98DDE4" />
                  <Text style={styles.completionText}>
                    Podcast generated! Check the Study tab to listen.
                  </Text>
                </View>

                <TouchableOpacity
                  style={[styles.button, styles.buttonSecondary, styles.startOverButton]}
                  onPress={() => {
                    setPodcastAudio(null);
                    setScriptLines([]);
                    setSegments([]);
                    setOutlineId(null);
                    setOutlineApproved(false);
                    setPodcastJob(null);
                    setJobProgress('');
                  }}
                >
                  <Text style={[styles.buttonText, styles.buttonTextSecondary]}>Start Over</Text>
                </TouchableOpacity>
              </View>
            ) : podcastJob && outlineApproved ? (
              <View style={styles.jobStatusContainer}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="hourglass-outline" size={14} color="#7dc2c7" />
                  <Text style={styles.sectionTitle}>Generation in Progress</Text>
                </View>

                <View style={styles.progressContainer}>
                  <AlmaSpinner size={40} color="#98DDE4" />
                  <Text style={styles.progressText}>{jobProgress}</Text>
                  <Text style={styles.statusText}>Status: {podcastJob.status}</Text>
                </View>

                <TouchableOpacity
                  style={[styles.button, styles.buttonSecondary]}
                  onPress={retryGeneration}
                  disabled={loading}
                >
                  <Text style={[styles.buttonText, styles.buttonTextSecondary]}>
                    {loading ? 'Retrying...' : 'Retry Generation'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.button, styles.buttonSecondary]}
                  onPress={() => {
                    setPodcastAudio(null);
                    setScriptLines([]);
                    setSegments([]);
                    setOutlineId(null);
                    setOutlineApproved(false);
                    setPodcastJob(null);
                    setJobProgress('');
                  }}
                >
                  <Text style={[styles.buttonText, styles.buttonTextSecondary]}>Cancel & Start Over</Text>
                </TouchableOpacity>
              </View>
            ) : scriptLines.length > 0 ? (
              <View style={styles.scriptContainer}>
                <View style={styles.sectionHeader}>
                  <Ionicons name="document-text-outline" size={14} color="#7dc2c7" />
                  <Text style={styles.sectionTitle}>Generated 2-Person Script</Text>
                </View>
                <ScrollView style={styles.scriptScroll}>
                  {scriptLines.map((line, index) => (
                    <View key={index} style={styles.scriptLineContainer}>
                      <View style={[styles.speakerTag, line.speaker === 'host' ? styles.hostTag : styles.expertTag]}>
                        <Text style={styles.speakerText}>
                          {line.speaker === 'host' ? '🎙️ Host' : '👨‍🏫 Expert'}
                        </Text>
                      </View>
                      <Text style={styles.scriptLineText}>{line.text}</Text>
                      <Text style={styles.timingText}>~{line.estSeconds}s</Text>
                    </View>
                  ))}
                </ScrollView>

                <TouchableOpacity
                  style={[styles.generateButton, generatingAudio && styles.buttonDisabled]}
                  onPress={generateAudio}
                  disabled={generatingAudio}
                >
                  {/* Subtle inner glow overlay */}
                  <LinearGradient
                    colors={['rgba(152, 221, 228, 0.12)', 'rgba(152, 221, 228, 0.06)', 'rgba(152, 221, 228, 0.02)', 'transparent']}
                    locations={[0, 0.4, 0.7, 1]}
                    start={{ x: 0, y: 1 }}
                    end={{ x: 0, y: 0 }}
                    style={styles.innerGlowOverlay}
                  />

                  {/* Button content */}
                  <View style={styles.buttonContent}>
                    {generatingAudio && <AlmaSpinner size={14} color="#98DDE4" />}
                    <Text style={styles.generateButtonText}>
                      {generatingAudio ? 'Generating...' : 'Generate Audio'}
                    </Text>
                  </View>

                  {/* Bottom edge highlight */}
                  <LinearGradient
                    colors={['transparent', 'rgba(152, 221, 228, 0.85)', 'transparent']}
                    locations={[0, 0.5, 1]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.bottomEdgeHighlight}
                  />
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.button, styles.buttonSecondary]}
                  onPress={() => {
                    setScriptLines([]);
                    setSegments([]);
                    setPodcastAudio(null);
                    setOutlineId(null);
                    setOutlineApproved(false);
                    setPodcastJob(null);
                    setJobProgress('');
                  }}
                >
                  <Text style={[styles.buttonText, styles.buttonTextSecondary]}>Start Over</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <>
                <View style={styles.lengthSection}>
              <View style={styles.sectionHeader}>
                <Ionicons name="time-outline" size={16} color="#7dc2c7" />
                <Text style={styles.sectionTitle}>Podcast Length</Text>
              </View>
              <View style={styles.lengthContainer}>
                {[
                  { key: 'short' as PodcastLength, label: 'Quick', description: '~5 min', icon: 'flash' },
                  { key: 'medium' as PodcastLength, label: 'Standard', description: '~15 min', icon: 'headset' },
                  { key: 'long' as PodcastLength, label: 'Deep', description: '~30 min', icon: 'telescope' }
                ].map((option) => {
                  const isRestricted = isFreeUser && (option.key === 'medium' || option.key === 'long');
                  return (
                    <TouchableOpacity
                      key={option.key}
                      style={[
                        styles.lengthOption,
                        length === option.key && styles.lengthOptionActive,
                        isRestricted && styles.lengthOptionDisabled,
                      ]}
                      onPress={() => {
                        if (isRestricted) {
                          Alert.alert(
                            'Plus Feature',
                            'Standard and Deep podcast lengths are available for Plus users. Upgrade to access longer podcasts.'
                          );
                          return;
                        }
                        setLength(option.key);
                      }}
                    >
                      <Ionicons
                        name={option.icon as any}
                        size={20}
                        color={length === option.key ? 'white' : (isRestricted ? '#888' : '#B0B0B0')}
                        style={styles.lengthIcon}
                      />
                      <Text style={[
                        styles.lengthLabel,
                        length === option.key && styles.lengthLabelActive,
                        isRestricted && styles.lengthLabelDisabled,
                      ]}>
                        {option.label}
                      </Text>
                      <Text style={[
                        styles.lengthDescription,
                        length === option.key && styles.lengthDescriptionActive,
                        isRestricted && styles.lengthDescriptionDisabled,
                      ]}>
                        {option.description}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
                </View>
              </View>

              <View style={styles.speakingStyleSection}>
              <View style={styles.sectionHeader}>
                <Ionicons name="chatbubble-outline" size={16} color="#7dc2c7" />
                <Text style={styles.sectionTitle}>Speaking Style</Text>
              </View>
              <View style={styles.styleContainer}>
                {[
                  { key: 'neutral' as SpeakingStyle, label: 'Neutral', description: 'Balanced', icon: 'people' },
                  { key: 'teacher' as SpeakingStyle, label: 'Educational', description: 'Detailed', icon: 'school' },
                  { key: 'storyteller' as SpeakingStyle, label: 'Storyteller', description: 'Engaging', icon: 'book' }
                ].map((option) => (
                  <TouchableOpacity
                    key={option.key}
                    style={[
                      styles.styleOption,
                      speakingStyle === option.key && styles.styleOptionActive,
                    ]}
                    onPress={() => setSpeakingStyle(option.key)}
                  >
                    <Ionicons
                      name={option.icon as any}
                      size={18}
                      color={speakingStyle === option.key ? 'white' : '#B0B0B0'}
                      style={styles.styleIcon}
                    />
                    <Text style={[
                      styles.styleLabel,
                      speakingStyle === option.key && styles.styleLabelActive,
                    ]}>
                      {option.label}
                    </Text>
                    <Text style={[
                      styles.styleDescription,
                      speakingStyle === option.key && styles.styleDescriptionActive,
                    ]}>
                      {option.description}
                    </Text>
                  </TouchableOpacity>
                  ))}
                </View>
              </View>

              {segments.length === 0 ? (
                <TouchableOpacity
                  style={[styles.generateButton, loading && styles.buttonDisabled]}
                  onPress={generateOutline}
                  disabled={loading}
                >
                  {/* Subtle inner glow overlay */}
                  <LinearGradient
                    colors={['rgba(152, 221, 228, 0.12)', 'rgba(152, 221, 228, 0.06)', 'rgba(152, 221, 228, 0.02)', 'transparent']}
                    locations={[0, 0.4, 0.7, 1]}
                    start={{ x: 0, y: 1 }}
                    end={{ x: 0, y: 0 }}
                    style={styles.innerGlowOverlay}
                  />

                  {/* Button content */}
                  <View style={styles.buttonContent}>
                    {loading && <AlmaSpinner size={14} color="#98DDE4" />}
                    <Text style={styles.generateButtonText}>
                      {loading ? 'Generating...' : 'Generate Outline'}
                    </Text>
                  </View>

                  {/* Bottom edge highlight */}
                  <LinearGradient
                    colors={['transparent', 'rgba(152, 221, 228, 0.85)', 'transparent']}
                    locations={[0, 0.5, 1]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.bottomEdgeHighlight}
                  />
                </TouchableOpacity>
              ) : (
                <>
                    <View style={styles.segmentsSection}>
                      <View style={styles.sectionHeader}>
                        <Ionicons name="list-outline" size={16} color="#7dc2c7" />
                        <Text style={styles.sectionTitle}>Segments</Text>
                      </View>

                      {segments && segments.length > 0 ? segments.map((segment, index) => renderSegment(segment, index)) : (
                        <Text style={styles.noSegmentsText}>No segments generated</Text>
                      )}

                      {/* Additional Instructions Section */}
                      <View style={styles.globalGuidanceSection}>
                        <Text style={styles.guidanceLabel}>Additional Instructions</Text>
                        <TextInput
                          style={styles.globalGuidanceInput}
                          placeholder="Coverage, topics, examples, or style preferences..."
                          placeholderTextColor="#666"
                          value={globalGuidance}
                          onChangeText={setGlobalGuidance}
                          multiline
                          textAlignVertical="top"
                        />
                      </View>
                    </View>

                  <TouchableOpacity
                    style={[styles.generateButton, styles.generateScriptButton, loading && styles.buttonDisabled]}
                    onPress={approveOutline}
                    disabled={loading}
                  >
                    {/* Subtle inner glow overlay */}
                    <LinearGradient
                      colors={['rgba(152, 221, 228, 0.12)', 'rgba(152, 221, 228, 0.06)', 'rgba(152, 221, 228, 0.02)', 'transparent']}
                      locations={[0, 0.4, 0.7, 1]}
                      start={{ x: 0, y: 1 }}
                      end={{ x: 0, y: 0 }}
                      style={styles.innerGlowOverlay}
                    />

                    {/* Button content */}
                    <View style={styles.buttonContent}>
                      {loading && <AlmaSpinner size={14} color="#98DDE4" />}
                      <Text style={styles.generateButtonText}>
                        {loading ? 'Starting Generation...' : 'Generate Podcast'}
                      </Text>
                    </View>

                    {/* Bottom edge highlight */}
                    <LinearGradient
                      colors={['transparent', 'rgba(152, 221, 228, 0.85)', 'transparent']}
                      locations={[0, 0.5, 1]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 0 }}
                      style={styles.bottomEdgeHighlight}
                    />
                  </TouchableOpacity>
                </>
              )}
              </>
            )}
          </ScrollView>

          <AlmaInlineNotice
            visible={showContentPrepNotice}
            message={contentPrepMessage}
            topOffset={40}
            onHidden={() => {
              setShowContentPrepNotice(false);
              setContentPrepMessage('');
              if (noticeTimeoutRef.current) {
                clearTimeout(noticeTimeoutRef.current);
                noticeTimeoutRef.current = null;
              }
            }}
          />

      {/* Ad Modal for insufficient credits */}
      <AdModal
        visible={showAdModal}
        message={adModalMessage}
        onClose={() => setShowAdModal(false)}
        onUpgradePress={onUpgradePress}
        onAdWatched={async () => {
          console.log('Ad watched, refreshing usage and retrying podcast generation');
          await refreshUsage();
          setShowAdModal(false);

          // Retry the pending action
          if (pendingPodcastRetry.current) {
            pendingPodcastRetry.current();
            pendingPodcastRetry.current = undefined;
          }
        }}
      />
      </BlurView>
    </View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
  },
  cardContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 0,
    overflow: 'hidden',
  },
  card: {
    flex: 1,
  },
  iridescentOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 20,
    paddingBottom: 16,
    borderBottomWidth: 0,
    borderBottomColor: 'transparent',
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  content: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 20,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: '#9CA3AF',
    lineHeight: 16,
  },
  section: {
    marginBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
    paddingLeft: 2,
  },
  lengthSection: {
    marginBottom: 24,
  },
  lengthContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
  },
  lengthOption: {
    width: '30%',
    aspectRatio: 1,
    backgroundColor: 'transparent',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  lengthOptionActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderColor: 'rgba(152, 221, 228, 0.8)',
    borderWidth: 2,
    shadowColor: '#55E7FF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  lengthIcon: {
    marginBottom: 4,
  },
  lengthLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#B0B0B0',
    marginBottom: 2,
    textAlign: 'center',
  },
  lengthLabelActive: {
    color: 'white',
    fontWeight: '600',
  },
  lengthDescription: {
    fontSize: 11,
    color: '#9CA3AF',
    textAlign: 'center',
  },
  lengthDescriptionActive: {
    color: 'rgba(255, 255, 255, 0.9)',
  },
  lengthOptionDisabled: {
    opacity: 0.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  lengthLabelDisabled: {
    color: '#888',
  },
  lengthDescriptionDisabled: {
    color: '#777',
  },
  speakingStyleSection: {
    marginBottom: 24,
  },
  styleContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    justifyContent: 'center',
  },
  styleOption: {
    width: '30%',
    aspectRatio: 1,
    backgroundColor: 'transparent',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  styleOptionActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderColor: 'rgba(152, 221, 228, 0.8)',
    borderWidth: 2,
    shadowColor: '#55E7FF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 6,
  },
  styleIcon: {
    marginBottom: 2,
  },
  styleLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: '#B0B0B0',
    marginBottom: 2,
    textAlign: 'center',
  },
  styleLabelActive: {
    color: 'white',
    fontWeight: '600',
  },
  styleDescription: {
    fontSize: 10,
    color: '#9CA3AF',
    textAlign: 'center',
    lineHeight: 12,
  },
  styleDescriptionActive: {
    color: 'rgba(255, 255, 255, 0.9)',
  },
  segmentsSection: {
    marginBottom: 24,
  },
  segment: {
    marginBottom: 8,
    backgroundColor: 'transparent',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    overflow: 'hidden',
  },
  segmentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
  },
  segmentLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  segmentDuration: {
    fontSize: 13,
    color: '#8E8E93',
    marginRight: 8,
  },
  button: {
    backgroundColor: 'transparent',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    paddingVertical: 12,
    paddingHorizontal: 16,
    alignItems: 'center',
    marginVertical: 6,
    position: 'relative',
    overflow: 'hidden',
  },
  generateButton: {
    backgroundColor: 'transparent',
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    marginVertical: 8,
    minHeight: 48,
  },
  innerGlowOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 8,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    zIndex: 2,
  },
  bottomEdgeHighlight: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: 1,
    borderBottomLeftRadius: 8,
    borderBottomRightRadius: 8,
  },
  generateButtonText: {
    fontSize: 16,
    fontWeight: '500',
    color: '#B0B0B0',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  buttonText: {
    color: '#B0B0B0',
    fontSize: 13,
    fontWeight: '500',
  },
  generateScriptButton: {
    marginBottom: 24,
  },
  scriptContainer: {
    flex: 1,
  },
  scriptScroll: {
    flex: 1,
    backgroundColor: 'transparent',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    padding: 12,
    maxHeight: 300,
  },
  scriptText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#FFFFFF',
  },
  emphasisContainer: {
    flexDirection: 'row',
    gap: 8,
    marginVertical: 4,
  },
  emphasisButton: {
    width: 36,
    height: 36,
    borderRadius: 6,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  emphasisButtonActive: {
    backgroundColor: '#7dc2c7',
    borderColor: '#7dc2c7',
  },
  emphasisButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#B0B0B0',
  },
  emphasisButtonTextActive: {
    color: 'white',
  },
  emphasisHint: {
    fontSize: 12,
    color: '#8E8E93',
    marginTop: 4,
  },
  audioContainer: {
    flex: 1,
    paddingVertical: 20,
  },
  completionMessage: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: 'rgba(152, 221, 228, 0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.35)',
    padding: 20,
    marginVertical: 16,
  },
  completionText: {
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '500',
    textAlign: 'center',
    flex: 1,
  },
  startOverButton: {
    marginTop: 16,
  },
  audioOptionsContainer: {
    marginVertical: 16,
  },
  buttonSecondary: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  buttonTextSecondary: {
    color: '#B0B0B0',
    fontSize: 16,
    fontWeight: '600',
  },
  noSegmentsText: {
    fontSize: 14,
    color: '#8E8E93',
    textAlign: 'center',
    padding: 20,
  },
  scriptLineContainer: {
    marginBottom: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  speakerTag: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    marginBottom: 8,
  },
  hostTag: {
    backgroundColor: 'rgba(125, 194, 199, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(125, 194, 199, 0.6)',
  },
  expertTag: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.25)',
  },
  speakerText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  scriptLineText: {
    fontSize: 15,
    lineHeight: 22,
    color: '#FFFFFF',
    marginBottom: 6,
  },
  timingText: {
    fontSize: 12,
    color: '#B0B0B0',
    textAlign: 'right',
  },
  infoBox: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    padding: 12,
    borderRadius: 8,
    marginBottom: 16,
  },
  infoText: {
    fontSize: 14,
    color: '#B0B0B0',
    textAlign: 'center',
  },
  globalGuidanceSection: {
    marginBottom: 20,
  },
  guidanceLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#9CA3AF',
    marginBottom: 8,
  },
  globalGuidanceInput: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 8,
    padding: 12,
    color: '#FFFFFF',
    fontSize: 14,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  segmentEdit: {
    padding: 16,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.15)',
  },
  summarySection: {
    marginBottom: 20,
  },
  summaryText: {
    fontSize: 14,
    lineHeight: 18,
    color: '#E0E0E0',
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 8,
    padding: 12,
  },
  detailLevelSection: {
    marginBottom: 20,
  },
  editLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#9CA3AF',
    marginBottom: 8,
  },
  detailLevelContainer: {
    flexDirection: 'row',
    gap: 10,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 8,
    padding: 8,
  },
  detailLevelOption: {
    flex: 1,
    backgroundColor: 'transparent',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    paddingVertical: 6,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 32,
  },
  detailLevelOptionActive: {
    backgroundColor: 'rgba(125, 194, 199, 0.2)',
    borderColor: 'rgba(125, 194, 199, 0.8)',
  },
  detailLevelLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: '#B0B0B0',
    textAlign: 'center',
  },
  detailLevelLabelActive: {
    color: 'white',
    fontWeight: '600',
  },
  detailLevelOptionDisabled: {
    opacity: 0.4,
    borderColor: 'rgba(152, 221, 228, 0.15)',
  },
  detailLevelLabelDisabled: {
    color: '#666',
  },
  notesSection: {
    marginTop: 4,
    marginBottom: 0,
  },
  notesInput: {
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    borderRadius: 8,
    padding: 12,
    color: '#FFFFFF',
    fontSize: 14,
    minHeight: 70,
    textAlignVertical: 'top',
  },
  // New job status styles
  jobStatusContainer: {
    flex: 1,
    paddingVertical: 20,
  },
  progressContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'transparent',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    padding: 30,
    marginVertical: 20,
  },
  progressText: {
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: '500',
    textAlign: 'center',
    marginTop: 16,
    marginBottom: 8,
  },
  statusText: {
    fontSize: 14,
    color: '#B0B0B0',
    textAlign: 'center',
  },
  approvedContainer: {
    marginVertical: 20,
  },
  approvalMessage: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: 'transparent',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    padding: 20,
  },
  approvalText: {
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '500',
    textAlign: 'center',
    flex: 1,
  },
});
