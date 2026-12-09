import React, { useState, useRef, useEffect, useImperativeHandle, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
  Dimensions,
  Modal,
  findNodeHandle,
  Platform,
  Keyboard,
  InputAccessoryView,
  KeyboardAvoidingView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import Svg, { Polygon, Defs, LinearGradient as SvgLinearGradient, Stop } from 'react-native-svg';
import { spacing } from '../utils/responsive';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
  interpolate,
  Extrapolate,
} from 'react-native-reanimated';
import { v4 as uuidv4 } from 'uuid';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Source, SummaryNode, isApiError } from '../types';
import { api } from '../services/api';
import { supabase } from '../config/supabase';
import { localStorageService } from '../services/localStorage';
import { storageService } from '../services/storage';
import { storageSettings } from '../services/storageSettings';
import { useAudioPlayer } from '../services/trackPlayerService';
import BottomMiniPlayer from './BottomMiniPlayer';
import { useNavigation } from '../contexts/NavigationContext';
import AlmaAlert from './AlmaAlert';
import AlmaInlineNotice from './AlmaInlineNotice';
import { AlmaSpinner } from './AlmaSpinner';
import { NotesBlockRenderer } from './NotesBlockRenderer';
import { AdModal } from './AdModal';
import { useUsageTracking } from '../contexts/UsageTrackingContext';

const COLLAPSED_BACKDROP_MULTIPLIER = 1.45;
const EXPANDED_BACKDROP_MULTIPLIER = 2.08;
const DEFAULT_BACKDROP_MULTIPLIER = EXPANDED_BACKDROP_MULTIPLIER;
const TEXT_INPUT_ACCESSORY_ID = 'richEditorTextAccessory';
import { showCompressionAlert } from '../utils/compressionAlert';
import { checkContentSizeAndWarn } from '../utils/contentSizeWarning';
import * as FileSystem from 'expo-file-system';
import { Directory, File, Paths } from 'expo-file-system';
import {
  ContentBlock,
  TextBlock,
  OutlineBlock,
  AnnotationBlock,
  NotesBlock,
  DocumentContent,
  createTextBlock,
  createOutlineBlock,
  createAnnotationBlock,
  createNotesBlock,
  createEmptyDocument,
  insertBlockAfter,
  removeBlock,
  updateBlock,
  serializeDocument,
  deserializeDocument,
} from './ContentBlock';

interface RichDocumentEditorProps {
  source: Source;
  sourceContent: string;
  onDocumentChange?: (document: DocumentContent) => void;
  onShowPodcastDrawer?: () => void;
  podcastDrawerVisible?: boolean;
  onCreateAnnotation?: (annotationBlock: AnnotationBlock) => void;
  onJumpToHighlight?: (annotationId: string) => void;
  isStudyTabActive?: boolean;
}

const RichDocumentEditor = React.forwardRef<RichDocumentEditorHandle, RichDocumentEditorProps>(RichDocumentEditorInner);

export default RichDocumentEditor;

export interface RichDocumentEditorHandle {
  createAnnotation: (annotationData: any) => void;
  scrollToAnnotation: (annotationId: string) => void;
  flushPendingSaves: () => Promise<void>;
}

function RichDocumentEditorInner(
  {
    source,
    sourceContent,
    onDocumentChange,
    onShowPodcastDrawer,
    podcastDrawerVisible,
    onCreateAnnotation,
    onJumpToHighlight,
    isStudyTabActive,
  }: RichDocumentEditorProps,
  ref: React.Ref<RichDocumentEditorHandle>
) {
  const [document, setDocument] = useState<DocumentContent>(createEmptyDocument());

  // Animation for Notes button glow
  const notesButtonGlow = useSharedValue(0);
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [generatingOutline, setGeneratingOutline] = useState(false);
  const [showDepthPicker, setShowDepthPicker] = useState(false);
  const [generatingNotes, setGeneratingNotes] = useState(false);
  const [showNotesDepthPicker, setShowNotesDepthPicker] = useState(false);
  const [documentLoaded, setDocumentLoaded] = useState(false);
  const scrollViewRef = useRef<ScrollView>(null);
  const audioPlayer = useAudioPlayer();
  const { cleanup: cleanupTrackPlayer } = audioPlayer;
  const [podcastGenerating, setPodcastGenerating] = useState(false);
  const [podcastProgress, setPodcastProgress] = useState<string>('');
  const [hasAudioForCurrentSource, setHasAudioForCurrentSource] = useState(false);
  const [hasPodcastInDatabase, setHasPodcastInDatabase] = useState(false);
  const [showTranscriptAlert, setShowTranscriptAlert] = useState(false);
  const [showContentPrepNotice, setShowContentPrepNotice] = useState(false);
  const [contentPrepMessage, setContentPrepMessage] = useState('');
  const [alertMessage, setAlertMessage] = useState('');
  const pollingIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const prevDrawerVisibleRef = useRef<boolean | undefined>(podcastDrawerVisible);
  const cloudSyncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const noticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const annotationRefs = useRef<Map<string, View>>(new Map());
  const annotationPositions = useRef<Map<string, number>>(new Map());
  const annotationIdToBlockId = useRef<Map<string, string>>(new Map());
  const textInputRefs = useRef<Map<string, TextInput>>(new Map());
  const blockViewRefs = useRef<Map<string, View>>(new Map());
  const blockPositions = useRef<Map<string, number>>(new Map());
  const pendingAnnotationQueue = useRef<any[]>([]);
  const [miniPlayerHidden, setMiniPlayerHidden] = useState(false);
  const [miniPlayerCollapsed, setMiniPlayerCollapsed] = useState(true);
  const [revealReady, setRevealReady] = useState(false);
  const [podcastTitle, setPodcastTitle] = useState<string>('AI-Generated Podcast');
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const insets = useSafeAreaInsets();
  const playerTranslateY = useSharedValue(60);
  const playerOpacity = useSharedValue(0);
  const { setShowTabBarBackdrop, setTabBarBackdropMultiplier } = useNavigation();
  const [showAdModal, setShowAdModal] = useState(false);
  const pendingNotesRetry = useRef<() => void>();
  const { refreshUsage, usage } = useUsageTracking();
  const isFreeUser = usage?.tier === 'free';

  useEffect(() => {
    return () => {
      cleanupTrackPlayer().catch((error) => {
        console.warn('⚠️ [STUDY] Failed to cleanup audio on unmount:', error);
      });
    };
  }, [cleanupTrackPlayer]);

  useEffect(() => {
    setMiniPlayerCollapsed(true);
    if (!hasAudioForCurrentSource || !audioPlayer.state.isLoaded) {
      setMiniPlayerHidden(false);
    }
  }, [hasAudioForCurrentSource, audioPlayer.state.isLoaded]);

  // Keyboard visibility listener
  useEffect(() => {
    const keyboardWillShow = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      (e) => {
        setIsKeyboardVisible(true);
        setKeyboardHeight(e.endCoordinates.height);
      }
    );

    const keyboardWillHide = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => {
        setIsKeyboardVisible(false);
        setKeyboardHeight(0);
      }
    );

    return () => {
      keyboardWillShow.remove();
      keyboardWillHide.remove();
    };
  }, []);

  // Check if notes already exist in the document
  const hasNotes = useMemo(() => {
    return document.blocks.some(block => block.type === 'notes');
  }, [document.blocks]);

  // Trigger shine animation when study tab opens (only if no notes exist)
  useEffect(() => {
    if (isStudyTabActive && documentLoaded && !hasNotes) {
      // Small delay to ensure document state is fully settled
      const timer = setTimeout(() => {
        // Double-check hasNotes after delay
        const currentHasNotes = document.blocks.some(block => block.type === 'notes');
        if (!currentHasNotes) {
          // Shimmer animation: sweep across twice
          notesButtonGlow.value = 0;
          notesButtonGlow.value = withTiming(1, { duration: 800 }, () => {
            notesButtonGlow.value = withTiming(0, { duration: 0 }, () => {
              notesButtonGlow.value = withTiming(1, { duration: 800 });
            });
          });
        }
      }, 300);

      return () => clearTimeout(timer);
    }
  }, [isStudyTabActive, hasNotes, documentLoaded]);

  const notesShineAnimatedStyle = useAnimatedStyle(() => {
    const translateX = interpolate(
      notesButtonGlow.value,
      [0, 1],
      [-200, 200],
      Extrapolate.CLAMP
    );
    const opacity = interpolate(
      notesButtonGlow.value,
      [0, 0.3, 0.7, 1],
      [0, 0.8, 0.8, 0],
      Extrapolate.CLAMP
    );
    return {
      transform: [{ translateX }],
      opacity,
    };
  });

  const notesBorderGlowStyle = useAnimatedStyle(() => {
    const borderOpacity = interpolate(
      notesButtonGlow.value,
      [0, 0.5, 1],
      [0, 0.6, 0],
      Extrapolate.CLAMP
    );
    return {
      opacity: borderOpacity,
    };
  });

  useEffect(() => {
    return () => {
      if (noticeTimeoutRef.current) {
        clearTimeout(noticeTimeoutRef.current);
      }
    };
  }, []);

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

  // Re-check for active podcasts when drawer closes
  useEffect(() => {
    const wasVisible = prevDrawerVisibleRef.current;
    const isVisible = podcastDrawerVisible;

    // Drawer just closed (was true, now false)
    if (wasVisible && !isVisible) {
      console.log('📻 Podcast drawer closed, checking for active podcasts...');
      // Wait a bit for the podcast job to be created
      setTimeout(async () => {
        const activePodcast = await api.getActivePodcastForSource(source.id);
        if (!isApiError(activePodcast) && activePodcast) {
          console.log('📻 Found active podcast after drawer close:', activePodcast.podcastId);
          setPodcastGenerating(true);
          startPollingPodcast(activePodcast.podcastId);
        }
      }, 500);
    }

    prevDrawerVisibleRef.current = isVisible;
  }, [podcastDrawerVisible, source.id]);

  // Helper: Load podcast audio with local caching
  const loadPodcastAudio = async (cloudPath: string): Promise<boolean> => {
    try {
      // Check for cached local file first
      const cacheDirPath = `${Paths.document.uri}podcast-audio/`;
      const audioFilePath = `${cacheDirPath}${source.id}.mp3`;
      const audioFile = new File(audioFilePath);

      if (audioFile.exists) {
        console.log('🎵 Loading podcast from local cache:', audioFilePath);
        await audioPlayer.loadAudio(audioFilePath, {
          title: source.title,
          artist: 'Alma — AI Podcast',
        });
        setHasAudioForCurrentSource(true);
        setHasPodcastInDatabase(true);
        return true;
      }

      // Not cached - download from cloud and cache locally
      console.log('📥 Downloading podcast audio to cache...');
      const audioUrl = await storageService.getAudioUrl(cloudPath);

      // Ensure cache directory exists
      const cacheDir = new Directory(cacheDirPath);
      if (!cacheDir.exists) {
        await cacheDir.create();
      }

      // Download to cache using fetch
      const response = await fetch(audioUrl);
      if (!response.ok) {
        console.warn('⚠️ Failed to download podcast audio:', response.status);
        return false;
      }

      // Get the audio data as blob and convert to base64
      const blob = await response.blob();
      const reader = new FileReader();

      return new Promise((resolve) => {
        reader.onloadend = async () => {
          try {
            const base64Data = (reader.result as string).split(',')[1];
            const audioFile = new File(audioFilePath);
            await audioFile.write(base64Data, { encoding: 'base64' });

            console.log('✅ Podcast cached locally:', audioFilePath);
            await audioPlayer.loadAudio(audioFilePath, {
              title: source.title,
              artist: 'Alma — AI Podcast',
            });
            setHasAudioForCurrentSource(true);
            setHasPodcastInDatabase(true);
            resolve(true);
          } catch (error) {
            console.warn('⚠️ Failed to write podcast to cache:', error);
            resolve(false);
          }
        };
        reader.readAsDataURL(blob);
      });
    } catch (error) {
      console.warn('⚠️ Failed to load podcast audio:', error);
      return false;
    }
  };

  // Handle podcast button - check for existing audio first
  const handlePodcastButton = async () => {
    // Check if audio source has transcript
    if (source.type === 'audio' && !sourceContent.trim()) {
      setAlertMessage('You need to transcribe your audio recording before you can generate a podcast.');
      setShowTranscriptAlert(true);
      return;
    }

    // Check content size and warn user if it will be truncated
    const { checkContentSizeAndWarn } = await import('../utils/contentSizeWarning');
    const shouldContinue = await checkContentSizeAndWarn(sourceContent.length);
    if (!shouldContinue) {
      console.log('📥 [PODCAST] User cancelled due to content size warning');
      return;
    }

    try {
      // Check the database for completed podcasts
      const { data: completedPodcast, error: podcastError } = await supabase
        .from('podcasts')
        .select('audio_url, status')
        .eq('source_id', source.id)
        .eq('status', 'complete')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!podcastError && completedPodcast?.audio_url) {
        console.log('🎵 Found completed podcast in database:', completedPodcast.audio_url);
        const loaded = await loadPodcastAudio(completedPodcast.audio_url);
        if (loaded) return;
      }

      // No existing podcast - show drawer to generate new one
      if (onShowPodcastDrawer) {
        onShowPodcastDrawer();
      }
    } catch (error) {
      console.error('Error handling podcast button:', error);
      // Fallback to showing drawer
      if (onShowPodcastDrawer) {
        onShowPodcastDrawer();
      }
    }
  };

  // Check for active podcast generation and poll status
  useEffect(() => {
    const checkActivePodcast = async () => {
      // Wait for TrackPlayer to initialize (max 3 seconds)
      let attempts = 0;
      while (audioPlayer.state.isLoading && !audioPlayer.state.uri && attempts < 30) {
        await new Promise(resolve => setTimeout(resolve, 100));
        attempts++;
      }

      // Clear podcast audio when switching sources without interrupting Focus audio playback
      const currentUri = audioPlayer.getCurrentUri();
      if (currentUri && currentUri.includes('podcast-audio')) {
        await audioPlayer.cleanup();
      }

      setHasAudioForCurrentSource(false);

      // Check database for completed podcast
      try {
        const { data: completedPodcast, error: podcastError } = await supabase
          .from('podcasts')
          .select('audio_url, status, title, id')
          .eq('source_id', source.id)
          .eq('status', 'complete')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (!podcastError && completedPodcast?.audio_url) {
          console.log('🎵 Found completed podcast in database on mount:', completedPodcast.audio_url);
          // Fetch the podcast title if available
          if (completedPodcast.title) {
            setPodcastTitle(completedPodcast.title);
          }
          const loaded = await loadPodcastAudio(completedPodcast.audio_url);
          if (loaded) {
            console.log('🎵 Auto-loaded completed podcast from database');
            return; // Don't poll if podcast is already complete
          }
        }
      } catch (error) {
        console.warn('Failed to check for completed podcasts:', error);
      }

      // Check for active podcast generation
      const activePodcast = await api.getActivePodcastForSource(source.id);
      if (!isApiError(activePodcast) && activePodcast) {
        console.log('📻 Found active podcast generation:', activePodcast.podcastId);
        setPodcastGenerating(true);

        // Start polling for updates
        startPollingPodcast(activePodcast.podcastId);
      }
    };

    checkActivePodcast();

    // Cleanup polling and audio on unmount or source change
    return () => {
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    };
  }, [source.id]);

  const startPollingPodcast = async (podcastId: string) => {
    // Clear any existing interval
    if (pollingIntervalRef.current) {
      clearInterval(pollingIntervalRef.current);
    }

    // Poll immediately
    await checkPodcastStatus(podcastId);

    // Then poll every 5 seconds
    pollingIntervalRef.current = setInterval(() => {
      checkPodcastStatus(podcastId);
    }, 5000);
  };

  const fetchPodcastTitle = async (podcastId: string) => {
    try {
      const { data: podcast, error } = await supabase
        .from('podcasts')
        .select('title')
        .eq('id', podcastId)
        .single();

      if (!error && podcast?.title) {
        console.log('🎙️ Podcast title:', podcast.title);
        setPodcastTitle(podcast.title);
      }
    } catch (error) {
      console.warn('Failed to fetch podcast title:', error);
    }
  };

  const checkPodcastStatus = async (podcastId: string) => {
    const result = await api.getPodcastStatus(podcastId, source.id);

    if (isApiError(result)) {
      console.error('Failed to get podcast status:', result.error);
      return;
    }

    // Update progress
    if (result.progress) {
      setPodcastProgress(result.progress);
    }

    // Check if complete
    if (result.status === 'complete' && result.audio_url) {
      console.log('✅ Podcast generation completed!');
      setPodcastGenerating(false);

      // Fetch the updated podcast title
      await fetchPodcastTitle(podcastId);

      // Clear polling
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }

      // Auto-load the completed podcast with caching
      try {
        const loaded = await loadPodcastAudio(result.audio_url);
        if (loaded) {
          console.log('🎵 Auto-loaded completed podcast');
        }
      } catch (error) {
        console.error('Failed to load completed podcast:', error);
        setHasAudioForCurrentSource(false);
      }
    }

    // Check if failed
    if (result.status.startsWith('failed_')) {
      console.error('Podcast generation failed:', result.status);
      setPodcastGenerating(false);
      setPodcastProgress('Generation failed');

      // Clear polling
      if (pollingIntervalRef.current) {
        clearInterval(pollingIntervalRef.current);
        pollingIntervalRef.current = null;
      }
    }
  };

  // Animation values
  const modalOpacity = useSharedValue(0);
  const overlayOpacity = useSharedValue(0);

  // Load saved document on mount
  useEffect(() => {
    loadSavedDocument();

    // Cleanup cloud sync timeout on unmount
    return () => {
      if (cloudSyncTimeoutRef.current) {
        clearTimeout(cloudSyncTimeoutRef.current);
      }
    };
  }, [source.id]);

  // Process pending annotations once document is loaded
  useEffect(() => {
    if (documentLoaded && pendingAnnotationQueue.current.length > 0) {
      console.log('📝 Processing pending annotations:', pendingAnnotationQueue.current.length);
      const annotations = [...pendingAnnotationQueue.current];
      pendingAnnotationQueue.current = [];

      annotations.forEach(data => {
        handleCreateAnnotation(data);
      });
    }
  }, [documentLoaded]);

  const loadSavedDocument = async () => {
    setDocumentLoaded(false);
    try {
      // Always try to load from cloud first (source of truth)
      await storageSettings.loadSettings();

      if (!storageSettings.isLocalOnly()) {
        try {
          const userId = await storageService.getUserId();
          const documentPath = `${userId}/documents/${source.id}.json`;

          // Use signed URL approach (more reliable)
          const { data: urlData, error: urlError } = await supabase.storage
            .from('alma-uploads')
            .createSignedUrl(documentPath, 60); // 60 second expiry

          if (urlError) {
            throw urlError;
          }

          if (!urlData?.signedUrl) {
            throw new Error('No signed URL returned');
          }

          // Download via fetch
          const response = await fetch(urlData.signedUrl);

          if (!response.ok) {
            throw new Error(`Failed to fetch document: ${response.status}`);
          }

          const cloudDocument = await response.text();
          const parsedDocument = deserializeDocument(cloudDocument);
          setDocument(parsedDocument);

          // Cache locally as backup
          await localStorageService.saveSourceDocument(source.id, cloudDocument);
          setDocumentLoaded(true);
          return;
        } catch (error) {
          // Silently fall through to local cache
          console.warn('Cloud load failed, using local cache');
        }
      }

      // Fallback to local cache (offline mode or cloud failed)
      const localDocument = await localStorageService.loadSourceDocument(source.id);
      if (localDocument) {
        const parsedDocument = deserializeDocument(localDocument);
        setDocument(parsedDocument);
        console.log('📝 Loaded document from local cache');
        setDocumentLoaded(true);
        return;
      }

      // No document anywhere - start with empty
      console.log('📝 Starting with empty document');
      setDocumentLoaded(true);
    } catch (error) {
      console.warn('Failed to load saved document:', error);
      setDocumentLoaded(true);
    }
  };

  const saveDocumentLocal = async (newDocument: DocumentContent) => {
    try {
      const serialized = serializeDocument(newDocument);
      await localStorageService.saveSourceDocument(source.id, serialized);
    } catch (error) {
      console.warn('Failed to save document locally:', error);
    }
  };

  const syncDocumentToCloud = async (newDocument: DocumentContent) => {
    try {
      const serialized = serializeDocument(newDocument);

      // Check if cloud storage is enabled
      await storageSettings.loadSettings();
      if (storageSettings.isLocalOnly()) {
        return; // Skip cloud sync in local-only mode
      }

      const userId = await storageService.getUserId();
      const documentPath = `${userId}/documents/${source.id}.json`;

      // Upload to fixed path (overwrites existing)
      const { error } = await supabase.storage
        .from('alma-uploads')
        .upload(documentPath, serialized, {
          contentType: 'application/json',
          upsert: true, // Overwrite existing file
        });

      if (error) {
        console.warn('Cloud sync failed:', error.message);
      }
    } catch (cloudError) {
      // Silently fail - will retry on next save
    }
  };

  const saveDocument = async (newDocument: DocumentContent) => {
    // Save to local cache immediately (instant, no waiting)
    await saveDocumentLocal(newDocument);

    // Debounce cloud sync - only sync after 5 seconds of no changes
    if (cloudSyncTimeoutRef.current) {
      clearTimeout(cloudSyncTimeoutRef.current);
    }

    cloudSyncTimeoutRef.current = setTimeout(() => {
      syncDocumentToCloud(newDocument);
    }, 5000); // 5 seconds debounce
  };

  const updateDocument = (updater: (doc: DocumentContent) => DocumentContent) => {
    setDocument(prevDoc => {
      const newDoc = updater(prevDoc);
      // Auto-save with a small delay
      setTimeout(() => saveDocument(newDoc), 1000);
      return newDoc;
    });
  };

  // Call onDocumentChange after document updates
  useEffect(() => {
    onDocumentChange?.(document);
  }, [document, onDocumentChange]);

  // Handle annotation creation from Reader tab
  const handleCreateAnnotation = (annotationData: any) => {
    const annotationBlock = createAnnotationBlock(
      annotationData.referenceText,
      annotationData.fullReferenceText,
      annotationData.startPosition,
      annotationData.endPosition,
      annotationData.content,
      {
        annotationId: annotationData.annotationId,
        blockId: annotationData.blockId,
        createdAt: annotationData.createdAt,
      }
    );

    updateDocument(doc => {
      return {
        ...doc,
        blocks: [...doc.blocks, annotationBlock],
        lastModified: new Date().toISOString(),
      };
    });

    // Focus the newly created annotation block and scroll it into view
    setFocusedBlockId(annotationBlock.id);
    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 0);

    // Call the parent callback if provided
    if (onCreateAnnotation) {
      onCreateAnnotation(annotationBlock);
    }
  };

  // Expose imperative API to parent
  useImperativeHandle(ref, () => ({
    createAnnotation: (data: any) => {
      if (documentLoaded) {
        // Document is loaded, create annotation immediately
        handleCreateAnnotation(data);
      } else {
        // Document still loading, queue the annotation
        console.log('📝 Queueing annotation until document loads');
        pendingAnnotationQueue.current.push(data);
      }
    },
    flushPendingSaves: async () => {
      // Force flush any pending auto-save operations
      if (cloudSyncTimeoutRef.current) {
        clearTimeout(cloudSyncTimeoutRef.current);
      }
      // Save the current document immediately
      await saveDocument(document);
    },
    scrollToAnnotation: (annotationId: string) => {
      const doScroll = (attempt: number) => {
        const scrollView = scrollViewRef.current;
        const blockId = annotationIdToBlockId.current.get(annotationId);
        const yPos = annotationPositions.current.get(annotationId);

        if (scrollView && typeof yPos === 'number') {
          scrollView.scrollTo({ y: Math.max(yPos - 40, 0), animated: true });
          if (blockId) setFocusedBlockId(blockId);
          return;
        }

        // Fallback to measureLayout if position not ready yet
        const targetRef: any = annotationRefs.current.get(annotationId);
        const scrollViewNode = scrollView ? findNodeHandle(scrollView) : null;

        if (targetRef && scrollView && scrollViewNode && typeof targetRef.measureLayout === 'function') {
          try {
            targetRef.measureLayout(
              scrollViewNode,
              (_x: number, y: number) => {
                scrollView.scrollTo({ y: Math.max(y - 40, 0), animated: true });
                if (blockId) setFocusedBlockId(blockId);
              },
              (error: any) => {
                console.warn('Failed to scroll to annotation (measureLayout error):', error);
              }
            );
            return;
          } catch (e) {
            console.warn('Failed to scroll to annotation (exception):', e);
          }
        }

        if (attempt < 8) {
          setTimeout(() => doScroll(attempt + 1), 100);
        } else {
          console.warn('scrollToAnnotation: target not ready after retries', {
            hasTarget: !!targetRef,
            hasScroll: !!scrollView,
            hasYPos: typeof yPos === 'number',
          });
        }
      };

      doScroll(0);
    },
  }));

  const getDepthLabel = (depth: number) => {
    const labels = {
      1: 'Minimal',
      2: 'Basic',
      3: 'Moderate',
      4: 'Detailed',
      5: 'Extensive'
    };
    return labels[depth as keyof typeof labels] || 'Unknown';
  };

  const getDepthDescription = (depth: number) => {
    const descriptions = {
      1: 'High-level overview',
      2: 'Key concepts',
      3: 'Balanced detail',
      4: 'Comprehensive coverage',
      5: 'In-depth analysis'
    };
    return descriptions[depth as keyof typeof descriptions] || '';
  };

  const depthLevels = [
    { level: 1, label: 'Minimal', description: 'High-level overview' },
    { level: 2, label: 'Basic', description: 'Key concepts' },
    { level: 3, label: 'Moderate', description: 'Balanced detail' },
    { level: 4, label: 'Detailed', description: 'Comprehensive coverage' },
    { level: 5, label: 'Extensive', description: 'In-depth analysis' },
  ];

  // Animation effects for backdrop
  useEffect(() => {
    if (showDepthPicker || showNotesDepthPicker) {
      overlayOpacity.value = withTiming(1, { duration: 200 });
      modalOpacity.value = withTiming(1, { duration: 200 });
    }
  }, [showDepthPicker, showNotesDepthPicker]);

  const animatedOverlayStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.value,
  }));

  const animatedModalStyle = useAnimatedStyle(() => ({
    opacity: modalOpacity.value,
  }));

  const handleDepthSelect = async (depth: number) => {
    setShowDepthPicker(false);
    await generateOutline(depth);
  };

  const notesDepthLevels = [
    { level: 1, label: 'Brief', description: 'Concise reference notes' },
    { level: 2, label: 'Standard', description: 'Balanced notes with examples' },
    { level: 3, label: 'Detailed', description: 'Comprehensive study notes' },
    { level: 4, label: 'Comprehensive', description: 'Extensive curriculum notes' },
  ];

  const handleNotesDepthSelect = async (depth: number) => {
    // Check if free user is trying to select restricted depth levels
    if (isFreeUser && (depth === 3 || depth === 4)) {
      setShowNotesDepthPicker(false);
      Alert.alert(
        'Plus Feature',
        'Detailed and Comprehensive note generation are available for Plus users. Upgrade to access deeper study notes.'
      );
      return;
    }

    setShowNotesDepthPicker(false);
    await generateNotes(depth);
  };

  const openDepthPicker = async () => {
    // Check if audio source has transcript
    if (source.type === 'audio' && !sourceContent.trim()) {
      setAlertMessage('You need to transcribe your audio recording before you can generate highlights.');
      setShowTranscriptAlert(true);
      return;
    }

    // Check content size and warn user if it will be truncated
    const shouldContinue = await checkContentSizeAndWarn(sourceContent.length);
    if (!shouldContinue) {
      console.log('📥 [HIGHLIGHTS] User cancelled due to content size warning');
      return;
    }

    setShowDepthPicker(true);
  };

  const closeDepthPicker = () => {
    setShowDepthPicker(false);
  };

  const generateOutline = async (selectedDepth: number) => {
    // For photo sources, load images and generate outline from them
    if (source.type === 'photo') {
      setGeneratingOutline(true);
      try {
        console.log('📥 [HIGHLIGHTS] Loading images for photo source:', source.id);
        const { loadPhotosAsBase64 } = await import('../services/imageLoader');

        if (!source.photo_content_ids || source.photo_content_ids.length === 0) {
          Alert.alert('No Photos', 'No photos available to generate outline from.');
          setGeneratingOutline(false);
          return;
        }

        const images = await loadPhotosAsBase64(source.photo_content_ids);
        console.log(`✅ [HIGHLIGHTS] Loaded ${images.length} images`);

        const result = await api.generateOutline('', selectedDepth, source.id, images);

        if (!isApiError(result)) {
          if (!result.nodes || !Array.isArray(result.nodes)) {
            console.error('Invalid API response - missing nodes array:', result);
            Alert.alert('Error', 'Unable to generate outline. Please try again.');
            return;
          }

          const { data: userData } = await supabase.auth.getUser();
          const userId = userData?.user?.id || 'anonymous';

          // Check storage mode to decide where to save nodes
          await storageSettings.loadSettings();
          const isLocalMode = storageSettings.isLocalOnly();

          const newNodes: SummaryNode[] = [];
          for (const node of result.nodes) {
            const newNode = {
              id: `temp-${uuidv4()}`,
              user_id: userId,
              source_id: source.id,
              path: node.path,
              title: node.title,
              text: node.text || (node.bullets ? node.bullets.join(' ') : ''),
              bullets: node.bullets,
              has_children: node.hasChildren,
              children: node.children,
              created_at: new Date().toISOString(),
            };

            newNodes.push(newNode);
          }

          // Save nodes to local storage for persistence
          try {
            await localStorageService.saveOutlineNodes(source.id, newNodes);
          } catch (error) {
            console.warn('Failed to save nodes to local storage:', error);
          }

          setShowDepthPicker(false);
        } else {
          Alert.alert('Error', 'Failed to generate outline. Please try again.');
        }
      } catch (error) {
        console.error('Error generating outline from photo source:', error);
        Alert.alert('Error', 'Failed to generate outline. Please try again.');
      } finally {
        setGeneratingOutline(false);
      }
      return;
    }

    // For text sources
    if (!sourceContent) {
      Alert.alert('No Content', 'No source content available to generate outline from.');
      return;
    }

    setGeneratingOutline(true);
    try {
      // Use getContentForAI() to load compressed content automatically
      console.log('📥 [HIGHLIGHTS] Loading AI-optimized content for:', source.id);
      const contentForAI = await storageService.getContentForAI(source.id, () => {
        // Show preparation notice when initial processing starts
        showCompressionAlert({
          showAlert: triggerContentPrepNotice,
          onConfirm: () => {}
        });
      });
      console.log(`✅ [HIGHLIGHTS] Content loaded successfully (${contentForAI.length} chars)`);

      const result = await api.generateOutline(contentForAI, selectedDepth, source.id);

      if (!isApiError(result)) {
        if (!result.nodes || !Array.isArray(result.nodes)) {
          console.error('Invalid API response - missing nodes array:', result);
          console.error('Invalid response from outline generation service:', result);
          Alert.alert('Error', 'Unable to generate outline. Please try again.');
          return;
        }

        const { data: userData } = await supabase.auth.getUser();
        const userId = userData?.user?.id || 'anonymous';

        // Check storage mode to decide where to save nodes
        await storageSettings.loadSettings();
        const isLocalMode = storageSettings.isLocalOnly();

        const newNodes: SummaryNode[] = [];
        for (const node of result.nodes) {
          const newNode = {
            id: `temp-${uuidv4()}`,
            user_id: userId,
            source_id: source.id,
            path: node.path,
            title: node.title,
            text: node.text || (node.bullets ? node.bullets.join(' ') : ''),
            bullets: node.bullets,
            has_children: node.hasChildren,
            children: node.children,
            created_at: new Date().toISOString(),
          };

          newNodes.push(newNode);
        }

        // Save nodes to local storage for persistence
        try {
          await localStorageService.saveOutlineNodes(source.id, newNodes);
        } catch (error) {
          console.warn('Failed to save nodes to local storage:', error);
        }

        // Create outline block and add to document
        const outlineBlock = createOutlineBlock(newNodes);
        // Auto-expand all bullets by default
        expandAllBullets(outlineBlock);

        // If the last block is empty text, replace it; otherwise add after the focused block or at the end
        updateDocument(doc => {
          const lastBlock = doc.blocks[doc.blocks.length - 1];
          const newTextBlock = createTextBlock(); // Always add a new empty text block after highlights

          if (lastBlock?.type === 'text' && (lastBlock as TextBlock).content.trim() === '') {
            // Replace empty last block with highlights, then add new empty text block
            return {
              ...doc,
              blocks: [...doc.blocks.slice(0, -1), outlineBlock, newTextBlock],
              lastModified: new Date().toISOString(),
            };
          } else if (focusedBlockId) {
            // Insert after focused block, then add new text block
            const inserted = insertBlockAfter(doc, focusedBlockId, outlineBlock);
            return {
              ...inserted,
              blocks: [...inserted.blocks, newTextBlock],
            };
          } else {
            // Add at the end with new text block
            return {
              ...doc,
              blocks: [...doc.blocks, outlineBlock, newTextBlock],
              lastModified: new Date().toISOString(),
            };
          }
        });

        Alert.alert('Success', 'Outline generated and added to your document!');
      } else {
        console.error('API error:', result.error);
        console.error('API error:', result.error);
        Alert.alert('Error', 'Unable to generate outline. Please try again.');
      }
    } catch (error) {
      console.error('Fatal error:', error);
      Alert.alert('Error', 'Error occurred, please try again later.');
    } finally {
      setGeneratingOutline(false);
    }
  };

  const openNotesDepthPicker = () => {
    // Check if audio source has transcript
    if (source.type === 'audio' && !sourceContent.trim()) {
      setAlertMessage('You need to transcribe your audio recording before you can generate notes.');
      setShowTranscriptAlert(true);
      return;
    }

    setShowNotesDepthPicker(true);
  };

  const closeNotesDepthPicker = () => {
    setShowNotesDepthPicker(false);
  };

  const generateNotes = async (selectedDepth: number) => {
    // Mark notes generation as started in AsyncStorage for persistence
    const generationKey = `notes_generation_${source.id}`;

    // For photo sources, generate notes from images
    if (source.type === 'photo') {
      setGeneratingNotes(true);

      // Save generation state
      try {
        await AsyncStorage.setItem(generationKey, JSON.stringify({
          startTime: Date.now(),
          sourceId: source.id,
          depth: selectedDepth
        }));
        console.log('💾 [NOTES] Saved generation state to AsyncStorage');
      } catch (error) {
        console.warn('⚠️ [NOTES] Failed to save generation state:', error);
      }

      try {
        // Load images from the photo source
        console.log('📥 [NOTES] Loading images for photo source:', source.id);
        const { loadPhotosAsBase64 } = await import('../services/imageLoader');

        if (!source.photo_content_ids || source.photo_content_ids.length === 0) {
          Alert.alert('No Photos', 'No photos available to generate notes from.');
          setGeneratingNotes(false);
          await AsyncStorage.removeItem(generationKey);
          return;
        }

        const images = await loadPhotosAsBase64(source.photo_content_ids);
        console.log(`✅ [NOTES] Loaded ${images.length} images`);

        const result = await api.generateNotes('', selectedDepth, source.id, images);

        if (!isApiError(result)) {
          if (!result.content || typeof result.content !== 'string') {
            console.error('Invalid API response - missing content:', result);
            Alert.alert('Error', 'Unable to generate notes. Please try again.');
            await AsyncStorage.removeItem(generationKey);
            return;
          }

          // Create notes block with plain text content
          const notesBlock = createNotesBlock(result.content, selectedDepth);

          // Always add notes at the beginning of the document
          updateDocument(doc => {
            // Filter out empty text blocks at the end
            const nonEmptyBlocks = doc.blocks.filter((block, index) => {
              if (block.type === 'text' && (block as TextBlock).content.trim() === '' && index === doc.blocks.length - 1) {
                return false;
              }
              return true;
            });

            return {
              ...doc,
              blocks: [notesBlock, ...nonEmptyBlocks]
            };
          });

          setShowNotesDepthPicker(false);
          await AsyncStorage.removeItem(generationKey);
        } else {
          console.error('API error:', result.error);

          // Check if it's an insufficient_credits error
          if (result.error === 'Server error: 402' || result.error?.includes('insufficient_credits')) {
            // Store retry function
            pendingNotesRetry.current = () => {
              generateNotes(selectedDepth);
            };

            // Show ad modal
            setShowAdModal(true);
            setGeneratingNotes(false);
            await AsyncStorage.removeItem(generationKey);
          } else {
            Alert.alert('Error', 'Failed to generate notes. Please try again.');
            await AsyncStorage.removeItem(generationKey);
          }
        }
      } catch (error) {
        console.error('Error generating notes from photo source:', error);
        Alert.alert('Error', 'Failed to generate notes. Please try again.');
        await AsyncStorage.removeItem(generationKey);
      } finally {
        setGeneratingNotes(false);
      }
      return;
    }

    // For text sources
    if (!sourceContent) {
      Alert.alert('No Content', 'No source content available to generate notes from.');
      return;
    }

    setGeneratingNotes(true);

    // Save generation state
    try {
      await AsyncStorage.setItem(generationKey, JSON.stringify({
        startTime: Date.now(),
        sourceId: source.id,
        depth: selectedDepth
      }));
      console.log('💾 [NOTES] Saved generation state to AsyncStorage');
    } catch (error) {
      console.warn('⚠️ [NOTES] Failed to save generation state:', error);
    }

    try {
      // Use getContentForAI() to load compressed content automatically
      console.log('📥 [NOTES] Loading AI-optimized content for:', source.id);
      const contentForAI = await storageService.getContentForAI(source.id, () => {
        // Show preparation notice when initial processing starts
        showCompressionAlert({
          showAlert: triggerContentPrepNotice,
          onConfirm: () => {}
        });
      });
      console.log(`✅ [NOTES] Content loaded successfully (${contentForAI.length} chars)`);

      const result = await api.generateNotes(contentForAI, selectedDepth, source.id);

      if (!isApiError(result)) {
        if (!result.content || typeof result.content !== 'string') {
          console.error('Invalid API response - missing content:', result);
          Alert.alert('Error', 'Unable to generate notes. Please try again.');
          await AsyncStorage.removeItem(generationKey);
          return;
        }

        // Create notes block with plain text content
        const notesBlock = createNotesBlock(result.content, selectedDepth);

        // Always add notes at the beginning of the document
        updateDocument(doc => {
          // Filter out empty text blocks at the end
          const nonEmptyBlocks = doc.blocks.filter((block, index) => {
            if (block.type === 'text' && (block as TextBlock).content.trim() === '' && index === doc.blocks.length - 1) {
              return false;
            }
            return true;
          });

          // Add notes at beginning with a new empty text block at the end
          return {
            ...doc,
            blocks: [notesBlock, ...nonEmptyBlocks, createTextBlock()],
            lastModified: new Date().toISOString(),
          };
        });

        Alert.alert('Success', 'Notes generated and added to your document!');
        await AsyncStorage.removeItem(generationKey);
      } else {
        console.error('API error:', result.error);

        // Check if it's an insufficient_credits error
        if (result.error === 'Server error: 402' || result.error?.includes('insufficient_credits')) {
          // Store retry function
          pendingNotesRetry.current = () => {
            generateNotes(selectedDepth);
          };

          // Show ad modal
          setShowAdModal(true);
          setGeneratingNotes(false);
          await AsyncStorage.removeItem(generationKey);
        } else {
          Alert.alert('Error', 'Unable to generate notes. Please try again.');
          await AsyncStorage.removeItem(generationKey);
        }
      }
    } catch (error) {
      console.error('Fatal error:', error);
      Alert.alert('Error', 'Error occurred, please try again later.');
      await AsyncStorage.removeItem(generationKey);
    } finally {
      setGeneratingNotes(false);
    }
  };

  const expandAllBullets = (outlineBlock: OutlineBlock) => {
    const newExpandedBullets = new Set<string>();
    const newExpandedSubBullets = new Set<string>();

    outlineBlock.nodes.forEach((node) => {
      if (Array.isArray(node.bullets)) {
        node.bullets.forEach((bullet, bulletIndex) => {
          const bulletChildren = typeof bullet === 'object' ? bullet.children || [] : [];
          if (bulletChildren.length > 0) {
            const bulletId = `${node.id}-bullet-${bulletIndex}`;
            newExpandedBullets.add(bulletId);

            bulletChildren.forEach((child, childIndex) => {
              const subBulletId = `${node.id}-bullet-${bulletIndex}-sub-${childIndex}`;
              newExpandedSubBullets.add(subBulletId);
            });
          }
        });
      }
    });

    outlineBlock.expandedBullets = newExpandedBullets;
    outlineBlock.expandedSubBullets = newExpandedSubBullets;
  };

  const addTextBlock = () => {
    const newBlock = createTextBlock();
    updateDocument(doc => {
      if (focusedBlockId) {
        return insertBlockAfter(doc, focusedBlockId, newBlock);
      } else {
        return {
          ...doc,
          blocks: [...doc.blocks, newBlock],
          lastModified: new Date().toISOString(),
        };
      }
    });
    setFocusedBlockId(newBlock.id);
  };

  const handleTextChange = (blockId: string, text: string) => {
    updateDocument(doc => updateBlock(doc, blockId, { content: text } as Partial<TextBlock>));
    // Scroll to the text block when typing
    setTimeout(() => scrollToFocusedBlock(), 0);
  };

  const handleDeleteBlock = (blockId: string, blockType?: string) => {
    // Show confirmation for highlights and notes
    if (blockType === 'outline' || blockType === 'notes') {
      const blockName = blockType === 'outline' ? 'Highlights' : 'AI-Generated Notes';
      Alert.alert(
        'Delete ' + blockName,
        'Are you sure you want to delete this ' + blockName.toLowerCase() + ' block? This cannot be undone.',
        [
          {
            text: 'Cancel',
            style: 'cancel',
          },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              updateDocument(doc => {
                // If it's the only block, ensure the document isn't left without an editable text block
                if (doc.blocks.length === 1) {
                  const onlyBlock = doc.blocks[0];
                  if (onlyBlock.type === 'text') {
                    // Clear content if it's the sole text block
                    return updateBlock(doc, blockId, { content: '' } as Partial<TextBlock>);
                  }
                  // Replace sole non-text block (e.g., notes/outline) with a fresh text block
                  return {
                    ...doc,
                    blocks: [createTextBlock()],
                    lastModified: new Date().toISOString(),
                  };
                }
                return removeBlock(doc, blockId);
              });
            },
          },
        ]
      );
    } else {
      // No confirmation for other block types
      updateDocument(doc => {
        // If it's the only block, ensure the document isn't left without an editable text block
        if (doc.blocks.length === 1) {
          const onlyBlock = doc.blocks[0];
          if (onlyBlock.type === 'text') {
            return updateBlock(doc, blockId, { content: '' } as Partial<TextBlock>);
          }
          return {
            ...doc,
            blocks: [createTextBlock()],
            lastModified: new Date().toISOString(),
          };
        }
        return removeBlock(doc, blockId);
      });
    }
  };

  const insertTemplate = (template: string) => {
    const newBlock = createTextBlock(template);
    updateDocument(doc => {
      if (focusedBlockId) {
        return insertBlockAfter(doc, focusedBlockId, newBlock);
      } else {
        return {
          ...doc,
          blocks: [...doc.blocks, newBlock],
          lastModified: new Date().toISOString(),
        };
      }
    });
    setFocusedBlockId(newBlock.id);
  };

  const templates = [
    {
      name: 'Questions',
      icon: 'help-circle-outline',
      template: 'Study Questions\n\n• \n• \n• \n\n'
    },
    {
      name: 'Key Points',
      icon: 'star-outline',
      template: 'Key Points\n\n• \n• \n• \n\n'
    },
    {
      name: 'Summary',
      icon: 'document-text-outline',
      template: 'Summary\n\n\n\n'
    }
  ];

  // Scroll to focused block whenever focusedBlockId changes
  useEffect(() => {
    if (focusedBlockId) {
      setTimeout(() => {
        const blockY = blockPositions.current.get(focusedBlockId);
        if (blockY !== undefined && scrollViewRef.current) {
          scrollViewRef.current.scrollTo({
            y: Math.max(blockY - 100, 0),
            animated: true,
          });
        }
      }, 50);
    }
  }, [focusedBlockId]);

  const scrollToFocusedBlock = () => {
    if (focusedBlockId) {
      const blockY = blockPositions.current.get(focusedBlockId);
      if (blockY !== undefined && scrollViewRef.current) {
        scrollViewRef.current.scrollTo({
          y: Math.max(blockY - 100, 0),
          animated: true,
        });
      }
    }
  };

  const renderTextBlock = (block: TextBlock, index: number) => {
    const isFocused = focusedBlockId === block.id;

    return (
      <View
        key={block.id}
        style={styles.blockContainer}
        ref={(ref) => {
          if (ref) {
            blockViewRefs.current.set(block.id, ref);
          } else {
            blockViewRefs.current.delete(block.id);
          }
        }}
        onLayout={(event) => {
          blockPositions.current.set(block.id, event.nativeEvent.layout.y);
        }}
      >
        {/* Block separator line (except for first block) */}
        {index > 0 && <View style={styles.blockSeparator} />}

        <View style={[styles.textBlockContainer, isFocused && styles.focusedBlock]}>
          <TextInput
            ref={(ref) => {
              if (ref) {
                textInputRefs.current.set(block.id, ref);
              } else {
                textInputRefs.current.delete(block.id);
              }
            }}
            style={styles.textInput}
            value={block.content}
            onChangeText={(text) => handleTextChange(block.id, text)}
            onFocus={() => setFocusedBlockId(block.id)}
            onBlur={() => setFocusedBlockId(null)}
            placeholder={index === 0 && block.content === '' ? "Start writing your notes here..." : "Continue writing..."}
            placeholderTextColor="#666"
            multiline
            textAlignVertical="top"
            inputAccessoryViewID={Platform.OS === 'ios' ? TEXT_INPUT_ACCESSORY_ID : undefined}
          />
          {/* Only show delete button when focused and not the only block */}
          {isFocused && document.blocks.length > 1 && (
            <TouchableOpacity
              style={styles.deleteBlockButton}
              onPress={() => handleDeleteBlock(block.id)}
            >
              <Ionicons name="trash-outline" size={16} color="#FF6B6B" />
            </TouchableOpacity>
          )}
        </View>
        {isFocused && (
          <View style={styles.blockActions}>
            <TouchableOpacity style={styles.actionButton} onPress={addTextBlock}>
              <Ionicons name="add" size={16} color="#98DDE4" />
              <Text style={styles.actionButtonText}>Add Text Block</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  const renderOutlineBlock = (block: OutlineBlock, index: number) => {
    const updateOutlineBlock = (updates: Partial<OutlineBlock>) => {
      updateDocument(doc => updateBlock(doc, block.id, updates));
    };

    const getNodeDepth = (path: string) => {
      return path.split('.').length;
    };

    const getNodesByParent = (parentPath: string | null) => {
      return block.nodes.filter((node) => {
        if (parentPath === null) {
          return !node.path.includes('.');
        }
        return (
          node.path.startsWith(parentPath + '.') &&
          node.path.split('.').length === parentPath.split('.').length + 1
        );
      });
    };

    const toggleNode = async (node: SummaryNode) => {
      const newExpanded = new Set(block.expandedNodes);

      if (newExpanded.has(node.path)) {
        newExpanded.delete(node.path);
      } else {
        newExpanded.add(node.path);

        if (node.has_children && getNodesByParent(node.path).length === 0) {
          await expandNode(node);
        }
      }

      updateOutlineBlock({ expandedNodes: newExpanded });
    };

    const toggleBullet = (nodeId: string, bulletIndex: number) => {
      const bulletId = `${nodeId}-bullet-${bulletIndex}`;
      const newExpanded = new Set(block.expandedBullets);

      if (newExpanded.has(bulletId)) {
        newExpanded.delete(bulletId);
      } else {
        newExpanded.add(bulletId);
      }

      updateOutlineBlock({ expandedBullets: newExpanded });
    };

    const toggleSubBullet = (nodeId: string, bulletIndex: number, subBulletIndex: number) => {
      const subBulletId = `${nodeId}-bullet-${bulletIndex}-sub-${subBulletIndex}`;
      const newExpanded = new Set(block.expandedSubBullets);

      if (newExpanded.has(subBulletId)) {
        newExpanded.delete(subBulletId);
      } else {
        newExpanded.add(subBulletId);
      }

      updateOutlineBlock({ expandedSubBullets: newExpanded });
    };

    const expandBulletWithAI = async (node: SummaryNode, bulletIndex: number, bulletText: string) => {
      const bulletId = `${node.id}-bullet-${bulletIndex}`;
      const bulletPath = `${node.path}.${bulletIndex + 1}`;

      const newLoading = new Set([...block.loadingAiBullets, bulletId]);
      updateOutlineBlock({ loadingAiBullets: newLoading });

      try {
        const result = await api.expand(
          sourceContent || bulletText,
          bulletPath,
          bulletText
        );

        if (!isApiError(result)) {
          const newAiExpanded = new Map(block.aiExpandedBullets);
          newAiExpanded.set(bulletId, result.children);

          // Auto-expand the bullet to show AI content
          const newExpanded = new Set(block.expandedBullets);
          newExpanded.add(bulletId);

          updateOutlineBlock({
            aiExpandedBullets: newAiExpanded,
            expandedBullets: newExpanded
          });
        }
      } catch (error) {
        console.error('Failed to expand bullet with AI:', error);
        console.error('Failed to expand bullet with AI:', error);
        Alert.alert('Error', 'Unable to expand. Please try again.');
      } finally {
        const newLoading = new Set(block.loadingAiBullets);
        newLoading.delete(bulletId);
        updateOutlineBlock({ loadingAiBullets: newLoading });
      }
    };

    const expandSubBulletWithAI = async (node: SummaryNode, bulletIndex: number, subBulletIndex: number, subBulletText: string) => {
      const subBulletId = `${node.id}-bullet-${bulletIndex}-sub-${subBulletIndex}`;
      const subBulletPath = `${node.path}.${bulletIndex + 1}.${subBulletIndex + 1}`;

      const newLoading = new Set([...block.loadingAiSubBullets, subBulletId]);
      updateOutlineBlock({ loadingAiSubBullets: newLoading });

      try {
        const result = await api.expand(
          sourceContent || subBulletText,
          subBulletPath,
          subBulletText
        );

        if (!isApiError(result)) {
          const newAiExpanded = new Map(block.aiExpandedSubBullets);
          newAiExpanded.set(subBulletId, result.children);

          // Auto-expand the sub-bullet to show AI content
          const newExpanded = new Set(block.expandedSubBullets);
          newExpanded.add(subBulletId);

          updateOutlineBlock({
            aiExpandedSubBullets: newAiExpanded,
            expandedSubBullets: newExpanded
          });
        }
      } catch (error) {
        console.error('Failed to expand sub-bullet with AI:', error);
        console.error('Failed to expand sub-bullet with AI:', error);
        Alert.alert('Error', 'Unable to expand. Please try again.');
      } finally {
        const newLoading = new Set(block.loadingAiSubBullets);
        newLoading.delete(subBulletId);
        updateOutlineBlock({ loadingAiSubBullets: newLoading });
      }
    };

    const expandNode = async (node: SummaryNode) => {
      const newLoading = new Set([...block.loadingNodes, node.path]);
      updateOutlineBlock({ loadingNodes: newLoading });

      try {
        const result = await api.expand(
          sourceContent || node.text,
          node.path,
          node.text
        );

        if (!isApiError(result)) {
          const { data: userData } = await supabase.auth.getUser();
          const userId = userData?.user?.id || 'anonymous';

          const newNodes: SummaryNode[] = [];
          for (const child of result.children) {
            const newNode = {
              id: `temp-${uuidv4()}`,
              user_id: userId,
              source_id: source.id,
              path: child.path,
              text: child.text,
              has_children: child.has_children,
              created_at: new Date().toISOString(),
            };

            newNodes.push(newNode);
          }

          updateOutlineBlock({ nodes: [...block.nodes, ...newNodes] });
        }
      } finally {
        const newLoading = new Set(block.loadingNodes);
        newLoading.delete(node.path);
        updateOutlineBlock({ loadingNodes: newLoading });
      }
    };

    const renderNode = (node: SummaryNode, level: number = 0) => {
      const depth = getNodeDepth(node.path);
      if (depth > block.depthLevel) return null;

      const children = getNodesByParent(node.path);
      const isExpanded = block.expandedNodes.has(node.path);
      const isLoading = block.loadingNodes.has(node.path);

      // Check if this is the new bullet format
      const isBulletFormat = node.bullets && node.bullets.length > 0;

      return (
        <View key={node.id} style={[styles.nodeContainer, { marginLeft: Math.min(level * 8, 16) }]}>
          <View style={styles.nodeHeader}>
            <View style={styles.nodeContent}>
              <View style={styles.nodeTextContainer}>
                {isBulletFormat ? (
                  <>
                    {/* Display title with bullet marker */}
                    {node.title && (
                      <View style={styles.titleContainer}>
                        <Text style={styles.bulletMarker}>•</Text>
                        <Text style={styles.nodeTitle}>{node.title}</Text>
                      </View>
                    )}
                    {/* Display bullet points */}
                    {node.bullets.map((bullet, bulletIndex) => {
                      // Handle both string and object formats
                      const bulletText = typeof bullet === 'string' ? bullet : bullet.text;
                      const bulletChildren = typeof bullet === 'object' ? bullet.children || [] : [];
                      const bulletId = `${node.id}-bullet-${bulletIndex}`;
                      const isBulletExpanded = block.expandedBullets.has(bulletId);
                      const hasBulletChildren = bulletChildren.length > 0;

                      return (
                        <View key={bulletIndex} style={styles.bulletContainer}>
                          <View style={styles.bulletHeaderContainer}>
                            <Text style={styles.mainBulletMarker}>•</Text>
                          </View>
                          <View style={styles.bulletContentContainer}>
                            <TouchableOpacity
                              style={styles.bulletTextContainer}
                              onPress={() => hasBulletChildren && toggleBullet(node.id, bulletIndex)}
                              disabled={!hasBulletChildren}
                            >
                              <Text style={styles.bulletText}>{bulletText}</Text>
                            </TouchableOpacity>
                            {/* Display children of this specific bullet */}
                            {hasBulletChildren && (
                              <View style={styles.subBulletsContainer}>
                                {bulletChildren.map((child, childIndex) => {
                                  const subBulletId = `${node.id}-bullet-${bulletIndex}-sub-${childIndex}`;
                                  const isSubBulletExpanded = block.expandedSubBullets.has(subBulletId);
                                  const hasSubChildren = false; // Original sub-bullets don't have children
                                  const hasAiChildren = block.aiExpandedSubBullets.has(subBulletId);

                                  return (
                                    <View key={childIndex} style={styles.subBulletContainer}>
                                      <View style={styles.subBulletHeaderContainer}>
                                        <Text style={styles.subBulletMarker}>◦</Text>
                                      </View>
                                      <TouchableOpacity
                                        style={styles.subBulletTextContainer}
                                        onPress={() => (hasSubChildren || hasAiChildren) && toggleSubBullet(node.id, bulletIndex, childIndex)}
                                        disabled={!hasSubChildren && !hasAiChildren}
                                      >
                                        <Text style={styles.subBulletText}>{child}</Text>
                                      </TouchableOpacity>
                                      {/* Display AI-generated content for sub-bullets */}
                                      {hasAiChildren && (
                                        <View style={styles.aiSubBulletsContainer}>
                                          {block.aiExpandedSubBullets.get(subBulletId)?.map((aiChild, aiIndex) => (
                                            <View key={aiIndex} style={styles.aiSubBulletContainer}>
                                              <Text style={styles.aiSubBulletMarker}>▸</Text>
                                              <Text style={styles.aiSubBulletText}>{aiChild.text}</Text>
                                            </View>
                                          ))}
                                        </View>
                                      )}
                                    </View>
                                  );
                                })}
                              </View>
                            )}
                            {/* Display AI-generated content for bullets */}
                            {block.aiExpandedBullets.has(bulletId) && (
                              <View style={styles.aiBulletsContainer}>
                                {block.aiExpandedBullets.get(bulletId)?.map((aiChild, aiIndex) => (
                                  <View key={`ai-${aiIndex}`} style={styles.aiSubBulletContainer}>
                                    <Text style={styles.aiSubBulletMarker}>▸</Text>
                                    <Text style={styles.aiSubBulletText}>{aiChild.text}</Text>
                                  </View>
                                ))}
                              </View>
                            )}
                          </View>
                        </View>
                      );
                    })}
                  </>
                ) : (
                  <>
                    {/* Fallback to old format */}
                    <Text style={styles.nodePath}>{node.path}</Text>
                    <Text style={styles.nodeText}>
                      {node.text}
                    </Text>
                  </>
                )}
              </View>
            </View>
          </View>

          {children.map((child) => renderNode(child, level + 1))}
        </View>
      );
    };

    const rootNodes = getNodesByParent(null);

    return (
      <View key={block.id} style={styles.blockContainer}>
        {/* Block separator line (except for first block) */}
        {index > 0 && <View style={styles.blockSeparator} />}

        <View style={styles.outlineBlockContainer}>
          <View style={styles.outlineHeader}>
            <View style={styles.outlineHeaderLeft}>
              <Ionicons name="list" size={20} color="#FFFFFF" />
              <Text style={styles.outlineHeaderText}>Highlights</Text>
            </View>
            <View style={styles.outlineHeaderRight}>
              <TouchableOpacity
                style={styles.deleteBlockButton}
                onPress={() => handleDeleteBlock(block.id, 'outline')}
              >
                <Ionicons name="trash-outline" size={16} color="#FF6B6B" />
              </TouchableOpacity>
            </View>
          </View>

          <View style={styles.outlineContent}>
            {rootNodes.length === 0 ? (
              <Text style={styles.emptyOutlineText}>No outline content available</Text>
            ) : (
              rootNodes.map((node) => renderNode(node))
            )}
          </View>
        </View>
      </View>
    );
  };

  const renderAnnotationBlock = (block: AnnotationBlock, index: number) => {
    const isFocused = focusedBlockId === block.id;
    annotationIdToBlockId.current.set(block.annotationId, block.id);

    return (
      <View
        key={block.id}
        style={styles.blockContainer}
        ref={(ref) => {
          if (ref) {
            blockViewRefs.current.set(block.id, ref);
          } else {
            blockViewRefs.current.delete(block.id);
          }
        }}
        onLayout={(event) => {
          blockPositions.current.set(block.id, event.nativeEvent.layout.y);
        }}
      >
        {/* Block separator line (except for first block) */}
        {index > 0 && <View style={styles.blockSeparator} />}

        <View
          style={[styles.textBlockContainer, styles.annotationBlockContainer, isFocused && styles.focusedBlock]}
          ref={(node) => {
            if (node) {
              annotationRefs.current.set(block.annotationId, node);
            } else {
              annotationRefs.current.delete(block.annotationId);
            }
          }}
          onLayout={(e) => {
            annotationPositions.current.set(block.annotationId, e.nativeEvent.layout.y);
          }}
        >
          {/* Reference text preview */}
          <View style={styles.annotationReference}>
            <View style={styles.annotationQuote}>
              <Ionicons name="chatbubble-outline" size={14} color="#98DDE4" />
            </View>
            <Text style={styles.annotationReferenceText}>
              "{block.referenceText}{block.fullReferenceText.length > block.referenceText.length ? '...' : ''}"
            </Text>
          </View>

          {/* Annotation content */}
          <TextInput
            ref={(ref) => {
              if (ref) {
                textInputRefs.current.set(block.id, ref);
              } else {
                textInputRefs.current.delete(block.id);
              }
            }}
            style={[styles.textInput, styles.annotationInput]}
            value={block.content}
            onChangeText={(text) => handleAnnotationChange(block.id, text)}
            onFocus={() => setFocusedBlockId(block.id)}
            onBlur={() => setFocusedBlockId(null)}
            autoFocus={isFocused}
            placeholder="Add your note about this text..."
            placeholderTextColor="#666"
            multiline
            textAlignVertical="top"
            inputAccessoryViewID={Platform.OS === 'ios' ? TEXT_INPUT_ACCESSORY_ID : undefined}
          />

          {/* Action buttons */}
          <View style={styles.annotationActions}>
            <TouchableOpacity
              style={styles.jumpToTextButton}
              onPress={() => jumpToHighlight(block.annotationId)}
            >
              <Ionicons name="arrow-back" size={14} color="#98DDE4" />
              <Text style={styles.jumpToTextButtonText}>Jump to Text</Text>
            </TouchableOpacity>
          </View>

          {isFocused && document.blocks.length > 1 && (
            <TouchableOpacity
              style={styles.deleteBlockButton}
              onPress={() => handleDeleteBlock(block.id)}
            >
              <Ionicons name="trash-outline" size={16} color="#FF6B6B" />
            </TouchableOpacity>
          )}
        </View>
        {isFocused && (
          <View style={styles.blockActions}>
            <TouchableOpacity style={styles.actionButton} onPress={addTextBlock}>
              <Ionicons name="add" size={16} color="#98DDE4" />
              <Text style={styles.actionButtonText}>Add Text Block</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    );
  };

  const handleAnnotationChange = (blockId: string, text: string) => {
    updateDocument(doc => updateBlock(doc, blockId, { content: text } as Partial<AnnotationBlock>));
    // Scroll to the annotation block when typing
    setTimeout(() => scrollToFocusedBlock(), 0);
  };

  const jumpToHighlight = (annotationId: string) => {
    onJumpToHighlight?.(annotationId);
  };

  const renderNotesBlock = (block: NotesBlock, index: number) => {
    const handleDelete = () => {
      handleDeleteBlock(block.id, 'notes');
    };

    const handleToggleCollapse = () => {
      updateDocument(doc => updateBlock(doc, block.id, { collapsed: !block.collapsed } as Partial<NotesBlock>));
    };

    return (
      <View key={block.id} style={styles.blockContainer}>
        {index > 0 && <View style={styles.blockSeparator} />}
        <NotesBlockRenderer
          block={block}
          onDelete={handleDelete}
          onToggleCollapse={handleToggleCollapse}
        />
      </View>
    );
  };

  const renderBlock = (block: ContentBlock, index: number) => {
    switch (block.type) {
      case 'text':
        return renderTextBlock(block, index);
      case 'outline':
        return renderOutlineBlock(block, index);
      case 'annotation':
        return renderAnnotationBlock(block, index);
      case 'notes':
        return renderNotesBlock(block, index);
      default:
        return null;
    }
  };

  const hasLoadedAudio = hasAudioForCurrentSource && audioPlayer.state.isLoaded;
  const playerVisible = hasLoadedAudio && !miniPlayerHidden;
  const revealButtonVisible = hasLoadedAudio && miniPlayerHidden && revealReady;

  useEffect(() => {
    if (!hasLoadedAudio || !miniPlayerHidden) {
      setRevealReady(false);
      return;
    }

    const timeout = setTimeout(() => setRevealReady(true), 220);
    return () => clearTimeout(timeout);
  }, [hasLoadedAudio, miniPlayerHidden]);

  useEffect(() => {
    if (playerVisible) {
      // Fade in and slide up smoothly
      playerOpacity.value = withTiming(1, { duration: 220 });
      playerTranslateY.value = withTiming(0, { duration: 240 });
      // We render the backdrop within this screen so ensure tab bar doesn't add one
      setShowTabBarBackdrop(false);
    } else {
      // Fade out and slide down smoothly
      playerOpacity.value = withTiming(0, { duration: 180 });
      playerTranslateY.value = withTiming(60, { duration: 200 });
      setShowTabBarBackdrop(false);
    }
    return () => setShowTabBarBackdrop(false);
  }, [playerVisible, playerOpacity, playerTranslateY, setShowTabBarBackdrop]);

  useEffect(() => {
    if (playerVisible) {
      setTabBarBackdropMultiplier(
        miniPlayerCollapsed ? COLLAPSED_BACKDROP_MULTIPLIER : EXPANDED_BACKDROP_MULTIPLIER
      );
    } else {
      setTabBarBackdropMultiplier(DEFAULT_BACKDROP_MULTIPLIER);
    }

    return () => setTabBarBackdropMultiplier(DEFAULT_BACKDROP_MULTIPLIER);
  }, [playerVisible, miniPlayerCollapsed, setTabBarBackdropMultiplier]);

  const bottomPlayerAnimatedStyle = useAnimatedStyle(() => ({
    opacity: playerOpacity.value,
    transform: [{ translateY: playerTranslateY.value }],
  }));

  // Align to the top of the tab bar relative to SafeAreaView content.
  // SafeAreaView already excludes the bottom inset, so do not add it here.
  const bottomOffset = 68;

  // Behind-tab-bar background sizing (match GlassTabBar width & radius)
  // Prepare overlap background dimensions to render within this screen
  const screenWidth = Dimensions.get('window').width;
  const glassWidth = Math.min(screenWidth * 0.82, screenWidth - spacing(36));
  const tabBarVisualHeight = 52 + spacing(5) * 2; // match GlassTabBar internal vertical padding
  const overlapGlassHeight = useMemo(
    () =>
      Math.round(
        tabBarVisualHeight *
          (miniPlayerCollapsed ? COLLAPSED_BACKDROP_MULTIPLIER : EXPANDED_BACKDROP_MULTIPLIER)
      ),
    [tabBarVisualHeight, miniPlayerCollapsed]
  );

  return (
    <>
      {/* Behind-the-tab-bar glass background rendered within the screen so the player stays above it */}
      {hasLoadedAudio && (
        <View
          pointerEvents="none"
          style={[styles.overlapBackgroundWrapper, { bottom: 16 }]}
        >
          <BlurView intensity={40} tint="light" style={[styles.overlapSimpleBlur, { width: glassWidth, height: overlapGlassHeight }]} />
        </View>
      )}

      <View style={styles.container}>
        {/* Footer at top */}
        <View style={styles.footer}>
          <Text style={styles.footerText}>
            {document.blocks.length} blocks • Automatically saved
          </Text>
        </View>

        {/* Single unified scroll area */}
        <ScrollView
          ref={scrollViewRef}
          style={styles.documentContainer}
          contentContainerStyle={[
            styles.documentContent,
            isKeyboardVisible && { paddingBottom: 200 + keyboardHeight },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
        {/* AI Generation Section */}
        <View style={styles.aiSectionContainer}>
          <View style={styles.aiSectionHeader}>
            <Ionicons name="sparkles" size={14} color="#98dde4" />
            <Text style={styles.aiSectionTitle}>AI Generations</Text>
          </View>

          {/* Generate Pills Row */}
          <View style={styles.generatePillsContainer}>
          {onShowPodcastDrawer && (
            <TouchableOpacity
              style={[
                styles.generatePill,
                (hasPodcastInDatabase || generatingOutline || podcastGenerating) && styles.pillDisabled
              ]}
              onPress={handlePodcastButton}
              disabled={hasPodcastInDatabase || generatingOutline || podcastGenerating}
            >
              {/* Pill content */}
              <View style={styles.pillContent}>
                {podcastGenerating ? (
                  <AlmaSpinner size={14} color="#98DDE4" />
                ) : hasPodcastInDatabase ? (
                  <Ionicons name="checkmark" size={16} color="#98DDE4" />
                ) : (
                  <Ionicons name="mic" size={16} color="#FFFFFF" />
                )}
                <Text style={[
                  styles.generatePillText,
                  hasPodcastInDatabase && { color: '#98DDE4', opacity: 0.8 }
                ]}>
                  {podcastGenerating ? 'Generating...' : hasPodcastInDatabase ? 'Podcast Ready' : 'Podcast'}
                </Text>
              </View>
            </TouchableOpacity>
          )}

          {/* HIGHLIGHTS BUTTON - HIDDEN */}
          {false && (
            <TouchableOpacity
              style={[styles.generateButton, { flex: 1, marginLeft: onShowPodcastDrawer ? 4 : 0, marginRight: 4 }]}
              onPress={openDepthPicker}
              disabled={generatingOutline}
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
                {generatingOutline ? (
                  <AlmaSpinner size={14} color="#98DDE4" />
                ) : (
                  <Ionicons name="list" size={16} color="#FFFFFF" />
                )}
                <Text style={styles.generateButtonText}>
                  {generatingOutline ? 'Generating...' : 'Highlights'}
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
          )}

          <TouchableOpacity
            style={[
              styles.generatePill,
              (hasNotes || generatingNotes) && styles.pillDisabled
            ]}
            onPress={openNotesDepthPicker}
            disabled={hasNotes || generatingNotes}
          >
            {/* Animation container - clips animations to pill bounds */}
            <View style={styles.pillAnimationContainer}>
              {/* Animated shine effect */}
              <Animated.View
                style={[
                  {
                    position: 'absolute',
                    top: 0,
                    left: -50,
                    right: -50,
                    bottom: 0,
                  },
                  notesShineAnimatedStyle,
                ]}
                pointerEvents="none"
              >
                <LinearGradient
                  colors={['transparent', 'rgba(255, 255, 255, 0.4)', 'transparent']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={{ flex: 1, width: 100 }}
                />
              </Animated.View>

              {/* Animated border glow */}
              <Animated.View
                style={[
                  {
                    position: 'absolute',
                    top: -1,
                    left: -1,
                    right: -1,
                    bottom: -1,
                    borderRadius: 20,
                    borderWidth: 2,
                    borderColor: '#98DDE4',
                  },
                  notesBorderGlowStyle,
                ]}
                pointerEvents="none"
              />
            </View>

            {/* Pill content */}
            <View style={styles.pillContent}>
              {generatingNotes ? (
                <AlmaSpinner size={14} color="#98DDE4" />
              ) : hasNotes ? (
                <Ionicons name="checkmark" size={16} color="#98DDE4" />
              ) : (
                <Ionicons name="pencil" size={16} color="#FFFFFF" />
              )}
              <Text style={[
                styles.generatePillText,
                hasNotes && { color: '#98DDE4', opacity: 0.8 }
              ]}>
                {generatingNotes ? 'Generating...' : hasNotes ? 'Notes Ready' : 'Notes'}
              </Text>
            </View>
          </TouchableOpacity>
        </View>

        </View>

        {/* MiniPlayer is rendered docked at bottom; keep space via paddingBottom above */}

        {/* Note Templates Section */}
        <View style={styles.templatesSection}>
          <View style={styles.templatesSectionHeader}>
            <Ionicons name="create-outline" size={16} color="#9CA3AF" />
            <Text style={styles.templatesSectionTitle}>Note Templates</Text>
          </View>

          <View style={styles.templatesGrid}>
            {templates.map((template, index) => (
              <React.Fragment key={index}>
                <TouchableOpacity
                  style={styles.templateButton}
                  onPress={() => insertTemplate(template.template)}
                >
                  <Ionicons name={template.icon as any} size={14} color="#9CA3AF" />
                  <Text style={styles.templateButtonText}>{template.name}</Text>
                </TouchableOpacity>
                {index < templates.length - 1 && (
                  <View style={styles.templateSeparator} />
                )}
              </React.Fragment>
            ))}
          </View>
        </View>

        {/* Document blocks */}
        {/* Render notes blocks first, then other blocks */}
        {document.blocks
          .filter(block => block.type === 'notes')
          .map((block, index) => renderBlock(block, index))}
        {document.blocks
          .filter(block => block.type !== 'notes')
          .map((block, index) => renderBlock(block, index + document.blocks.filter(b => b.type === 'notes').length))}
      </ScrollView>
      </View>

      {/* Bottom-docked MiniPlayer for podcast with full-width background */}
      {hasLoadedAudio && (
        <View style={[styles.bottomBarWrapper, { bottom: bottomOffset }]} pointerEvents="box-none">
          <Animated.View
            style={[styles.bottomBackground, bottomPlayerAnimatedStyle, { paddingBottom: 0 }]}
            pointerEvents={playerVisible ? 'auto' : 'none'}
          >
            <View style={styles.bottomPlayerInner}>
              <BottomMiniPlayer
                podcastTitle={podcastTitle}
                onClose={() => {
                  setMiniPlayerHidden(true);
                  setMiniPlayerCollapsed(true);
                }}
                onCollapse={() => setMiniPlayerCollapsed(true)}
                onExpand={() => setMiniPlayerCollapsed(false)}
                style={styles.miniPlayerShellOverride}
                embedded
                collapsed={miniPlayerCollapsed}
              />
            </View>
          </Animated.View>
        </View>
      )}

      {revealButtonVisible && (
        <View style={[styles.bottomBarWrapper, { bottom: bottomOffset }]} pointerEvents="box-none">
          <View
            style={[styles.bottomBackground, { paddingBottom: 0 }]}
          >
            <View style={styles.bottomPlayerInner}>
              <TouchableOpacity
                style={styles.showPlayerButton}
                activeOpacity={0.85}
                onPress={() => {
                  setMiniPlayerHidden(false);
                  setMiniPlayerCollapsed(true);
                }}
              >
                <Ionicons name="chevron-up" size={16} color="#98DDE4" />
                <Text style={styles.showPlayerText}>Show Podcast Player</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* Depth Level Picker Modal */}
      <Modal
        transparent={true}
        visible={showDepthPicker}
        animationType="fade"
        onRequestClose={closeDepthPicker}
      >
        <Animated.View style={[styles.modalOverlay, animatedOverlayStyle]}>
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={closeDepthPicker}
          />
          <Animated.View style={[styles.modalContainer, animatedModalStyle]}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Detail Level</Text>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={closeDepthPicker}
              >
                <Ionicons name="close" size={24} color="#999" />
              </TouchableOpacity>
            </View>

            <View style={styles.modalContent}>
              {depthLevels.map((option, index) => (
                <TouchableOpacity
                  key={option.level}
                  style={[
                    styles.depthOption,
                    index === depthLevels.length - 1 && styles.depthOptionLast
                  ]}
                  onPress={() => handleDepthSelect(option.level)}
                >
                  <View style={styles.depthOptionContent}>
                    <Text style={styles.depthOptionLabel}>{option.label}</Text>
                    <Text style={styles.depthOptionDescription}>{option.description}</Text>
                  </View>
                  <Ionicons name="chevron-forward" size={20} color="#666" />
                </TouchableOpacity>
              ))}
            </View>

            <TouchableOpacity
              style={styles.modalCancelButton}
              onPress={closeDepthPicker}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>
      </Modal>

      {/* Notes Depth Picker Modal */}
      <Modal
        transparent
        visible={showNotesDepthPicker}
        animationType="fade"
        onRequestClose={closeNotesDepthPicker}
      >
        <Animated.View style={[styles.modalOverlay, animatedOverlayStyle]}>
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={closeNotesDepthPicker}
          />
          <Animated.View style={[styles.modalContainer, animatedModalStyle]}>
            <BlurView intensity={30} tint="dark" style={styles.modalBlurBackground} />

            {/* Subtle gradient overlay */}
            <LinearGradient
              colors={['rgba(152, 221, 228, 0.06)', 'transparent', 'rgba(152, 221, 228, 0.03)']}
              locations={[0, 0.5, 1]}
              style={styles.modalGradientOverlay}
            />

            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Notes Detail Level</Text>
            </View>

            <View style={styles.modalContent}>
              {notesDepthLevels.map((option, index) => {
                const colors = [
                  '#98DDE4', // Light cyan - Brief/minimal
                  '#6BAFFF', // Medium blue - Standard
                  '#9D7EFF', // Purple - Detailed/deep
                  '#D77AFF', // Vibrant purple - Comprehensive/extensive
                ];
                const cardColor = colors[index % colors.length];
                const isRestricted = isFreeUser && (option.level === 3 || option.level === 4);

                return (
                  <TouchableOpacity
                    key={option.level}
                    style={[
                      styles.depthOptionCardContainer,
                      isRestricted && styles.depthOptionCardDisabled,
                    ]}
                    onPress={() => handleNotesDepthSelect(option.level)}
                    activeOpacity={0.8}
                  >
                    {/* Background card matching summary-style transparent card */}
                    <View style={styles.depthOptionCard}>
                      {/* Top accent bar */}
                      <View
                        style={[
                          styles.slantedLightBar,
                          {
                            backgroundColor: cardColor,
                            top: 0,
                          },
                          isRestricted && styles.slantedLightBarDisabled,
                        ]}
                      />
                      {/* Glow effect */}
                      <LinearGradient
                        colors={[`${cardColor}60`, `${cardColor}20`, 'transparent']}
                        start={{ x: 0.5, y: 0 }}
                        end={{ x: 0.5, y: 1 }}
                        style={[
                          styles.slantedGlow,
                          { top: 0 },
                        ]}
                      />

                      {/* Content */}
                      <View style={styles.depthCardContent}>
                        <Text style={[
                          styles.depthCardLabel,
                          isRestricted && styles.depthCardLabelDisabled,
                        ]}>{option.label}</Text>
                        <Text style={[
                          styles.depthCardDescription,
                          isRestricted && styles.depthCardDescriptionDisabled,
                        ]}>{option.description}</Text>
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>

            <TouchableOpacity
              style={styles.modalCancelButton}
              onPress={closeNotesDepthPicker}
              activeOpacity={0.7}
            >
              <Text style={styles.modalCancelText}>Cancel</Text>
            </TouchableOpacity>
          </Animated.View>
        </Animated.View>
      </Modal>

      {/* Transcription Required Alert */}
      <AlmaAlert
        visible={showTranscriptAlert}
        title="Transcription Required"
        message={alertMessage}
        icon="document-text"
        iconColor="#98DDE4"
        onDismiss={() => setShowTranscriptAlert(false)}
      />

      <AlmaInlineNotice
        visible={showContentPrepNotice}
        message={contentPrepMessage}
        topOffset={34}
        onHidden={() => {
          setShowContentPrepNotice(false);
          setContentPrepMessage('');
          if (noticeTimeoutRef.current) {
            clearTimeout(noticeTimeoutRef.current);
            noticeTimeoutRef.current = null;
          }
        }}
      />

      {/* Keyboard Accessory View with Done Button */}
      {Platform.OS === 'ios' && (
        <InputAccessoryView nativeID={TEXT_INPUT_ACCESSORY_ID}>
          <View style={styles.keyboardAccessory}>
            <TouchableOpacity
              style={styles.keyboardDoneButton}
              onPress={() => Keyboard.dismiss()}
            >
              <Text style={styles.keyboardDoneText}>Done</Text>
            </TouchableOpacity>
          </View>
        </InputAccessoryView>
      )}

      {/* Ad Modal for insufficient credits */}
      <AdModal
        visible={showAdModal}
        onClose={() => setShowAdModal(false)}
        onAdWatched={async () => {
          console.log('Ad watched, refreshing usage and retrying notes generation');
          await refreshUsage();

          // Retry the pending action
          if (pendingNotesRetry.current) {
            pendingNotesRetry.current();
            pendingNotesRetry.current = undefined;
          }

          // Don't close modal automatically - let user use the close button
        }}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  generateOutlineButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: 6,
    gap: 4,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
  },
  generateOutlineButtonDisabled: {
    opacity: 0.6,
  },
  generateOutlineButtonText: {
    fontSize: 12,
    color: '#98DDE4',
    fontWeight: '600',
  },
  depthButton: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
  },
  // Note Templates Section styles
  templatesSection: {
    paddingHorizontal: 16,
    marginBottom: 24,
  },
  templatesSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
    paddingLeft: 4,
  },
  templatesSectionTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: '#9CA3AF',
  },
  templatesGrid: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  templateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1a1a1a',
    paddingVertical: 6,
    paddingHorizontal: 8,
    borderRadius: 5,
    gap: 4,
    flex: 1,
    minWidth: 0,
  },
  templateSeparator: {
    width: 1,
    height: 16,
    backgroundColor: '#333',
    marginHorizontal: 6,
    opacity: 0.6,
  },
  templateButtonText: {
    fontSize: 13,
    color: '#B0B0B0',
    fontWeight: '500',
    flex: 1,
    textAlign: 'center',
  },
  documentContainer: {
    flex: 1,
  },
  documentContent: {
    padding: 16,
    paddingBottom: 200, // Base extra space for tab bar
  },
  blockContainer: {
    marginBottom: 24,
  },
  blockSeparator: {
    height: 1,
    backgroundColor: '#333',
    marginHorizontal: 20,
    marginBottom: 16,
    opacity: 0.5,
  },
  textBlockContainer: {
    backgroundColor: 'transparent',
    position: 'relative',
  },
  focusedBlock: {
    opacity: 1,
  },
  textInput: {
    fontSize: 16,
    lineHeight: 24,
    color: '#FFFFFF',
    padding: 16,
    textAlignVertical: 'top',
    minHeight: 60,
  },
  deleteBlockButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    padding: 4,
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
    borderRadius: 4,
  },
  blockActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 8,
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'transparent',
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 4,
    gap: 4,
  },
  actionButtonText: {
    fontSize: 12,
    color: '#98DDE4',
    fontWeight: '500',
  },
  outlineBlockContainer: {
    backgroundColor: 'transparent',
    padding: 16,
  },
  outlineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  outlineHeaderText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  outlinePreview: {
    fontSize: 14,
    color: '#999',
  },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 2,
    paddingBottom: 2,
    backgroundColor: '#0a0a0a',
  },
  footerText: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
  },
  // AI Section styles
  aiSectionContainer: {
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  aiSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
    paddingLeft: 4,
  },
  aiSectionTitle: {
    fontSize: 14,
    fontWeight: '500',
    color: '#9CA3AF',
  },
  sectionSeparator: {
    height: 1,
    backgroundColor: '#333',
    marginHorizontal: 20,
    marginBottom: 16,
    opacity: 0.5,
  },
  // Generate pills container and styles
  generatePillsContainer: {
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'flex-start',
    paddingLeft: 4,
  },
  generatePill: {
    flex: 1,
    backgroundColor: 'rgba(26, 26, 26, 0.9)',
    borderRadius: 20,
    overflow: 'visible',
    position: 'relative',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.15)',
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.25,
    shadowRadius: 6,
    elevation: 6,
  },
  pillDisabled: {
    opacity: 0.6,
    backgroundColor: 'rgba(21, 21, 21, 0.9)',
  },
  pillAnimationContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    borderRadius: 20,
  },
  pillContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    zIndex: 2,
  },
  generatePillText: {
    fontSize: 13,
    fontWeight: '500',
    color: '#FFFFFF',
  },
  // Legacy button styles (kept for compatibility)
  generateButtonsContainer: {
    flexDirection: 'row',
    gap: 0,
    justifyContent: 'center',
  },
  generateButton: {
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
    overflow: 'hidden',
    position: 'relative',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
  },
  buttonDisabled: {
    opacity: 0.5,
    backgroundColor: '#151515',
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
    fontSize: 13,
    fontWeight: '500',
    color: '#B0B0B0',
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  modalContainer: {
    backgroundColor: 'transparent',
    borderRadius: 18,
    margin: 40,
    width: '85%',
    maxWidth: 340,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 12,
    },
    shadowOpacity: 0.6,
    shadowRadius: 24,
    elevation: 20,
    overflow: 'hidden',
  },
  modalBlurBackground: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  modalGradientOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 20,
    zIndex: 1,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  closeButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    paddingHorizontal: 0,
    paddingVertical: 12,
    gap: 0,
    zIndex: 1,
  },
  depthOptionCardContainer: {
    position: 'relative',
    marginHorizontal: 20,
    marginBottom: 10,
  },
  depthOptionCard: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    backgroundColor: 'transparent',
    overflow: 'hidden',
    position: 'relative',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
    paddingVertical: 12,
    paddingHorizontal: 16,
  },
  depthCardTouchable: {
    paddingVertical: 18,
    paddingHorizontal: 20,
  },
  slantedLightBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 2.5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.3,
    shadowRadius: 2,
    elevation: 2,
    zIndex: 1,
  },
  slantedGlow: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 30,
    pointerEvents: 'none',
    zIndex: 2,
  },
  lightBar: {
    position: 'absolute',
    left: -20,
    right: -20,
    height: 5,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.6,
    shadowRadius: 4,
    elevation: 4,
  },
  lightBarTop: {
    top: 0,
  },
  lightBarBottom: {
    bottom: 0,
  },
  lightBarGlow: {
    position: 'absolute',
    left: 0,
    right: 0,
  },
  lightBarGlowTop: {
    top: 0,
    height: 60,
  },
  lightBarGlowBottom: {
    bottom: 0,
    height: 60,
  },
  depthCardContent: {
    zIndex: 10,
    position: 'relative',
  },
  depthCardLabel: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.3,
    marginBottom: 4,
    zIndex: 10,
  },
  depthCardDescription: {
    fontSize: 13,
    color: '#AAAAAA',
    lineHeight: 18,
    fontWeight: '400',
    zIndex: 10,
  },
  depthOptionCardDisabled: {
    opacity: 0.5,
  },
  slantedLightBarDisabled: {
    opacity: 0.4,
  },
  depthCardLabelDisabled: {
    color: '#888',
  },
  depthCardDescriptionDisabled: {
    color: '#666',
  },
  modalCancelButton: {
    paddingHorizontal: 20,
    paddingVertical: 14,
    alignItems: 'center',
    zIndex: 1,
    marginHorizontal: 0,
    marginBottom: 4,
  },
  modalCancelText: {
    fontSize: 16,
    color: '#999',
    fontWeight: '500',
  },
  // Outline block styles
  outlineHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  outlineHeaderRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  outlineControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  depthIndicator: {
    fontSize: 11,
    color: '#999',
  },
  outlineContent: {
    paddingTop: 8,
  },
  emptyOutlineText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    fontStyle: 'italic',
  },
  // Outline node styles (copied from OutlineView)
  nodeContainer: {
    marginBottom: 8,
  },
  nodeHeader: {
    backgroundColor: 'transparent',
    padding: 4,
  },
  nodeContent: {
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  nodeTextContainer: {
    flex: 1,
  },
  titleContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  bulletMarker: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#98DDE4',
    marginRight: 10,
    marginTop: 1,
  },
  nodeTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    flex: 1,
    lineHeight: 24,
  },
  bulletContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingLeft: 4,
    marginBottom: 4,
  },
  bulletHeaderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  bulletExpandButton: {
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 4,
  },
  bulletContentContainer: {
    flex: 1,
    flexDirection: 'column',
  },
  bulletTextContainer: {
    flex: 1,
  },
  bulletText: {
    fontSize: 15,
    color: '#CCC',
    lineHeight: 20,
    marginBottom: 3,
  },
  mainBulletMarker: {
    fontSize: 16,
    color: '#CCC',
    marginRight: 8,
    marginTop: 1,
    fontWeight: '500',
    minWidth: 8,
  },
  subBulletsContainer: {
    paddingLeft: 4,
    marginTop: 2,
  },
  subBulletContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 2,
    paddingLeft: 2,
  },
  subBulletHeaderContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  subBulletTextContainer: {
    flex: 1,
  },
  subBulletMarker: {
    fontSize: 12,
    color: '#999',
    marginRight: 6,
    marginTop: 1,
    minWidth: 6,
  },
  subBulletText: {
    flex: 1,
    fontSize: 14,
    color: '#AAA',
    lineHeight: 18,
  },
  // AI-generated content styles
  aiBulletsContainer: {
    paddingLeft: 4,
    marginTop: 2,
    backgroundColor: 'transparent',
    paddingVertical: 2,
  },
  aiSubBulletsContainer: {
    paddingLeft: 4,
    marginTop: 2,
    backgroundColor: 'transparent',
    paddingVertical: 2,
  },
  aiSubBulletContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 3,
    paddingLeft: 4,
  },
  aiSubBulletMarker: {
    fontSize: 12,
    color: '#FF6B35',
    marginRight: 6,
    marginTop: 2,
    fontWeight: '600',
    minWidth: 8,
  },
  aiSubBulletText: {
    flex: 1,
    fontSize: 13,
    color: '#8B4513',
    lineHeight: 17,
    fontStyle: 'italic',
  },
  // Old format styles (kept for backward compatibility)
  nodePath: {
    fontSize: 12,
    color: '#999',
    marginBottom: 4,
  },
  nodeText: {
    fontSize: 15,
    color: '#CCC',
  },
  // Bottom MiniPlayer wrapper and background
  bottomBarWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
  },
  bottomBackground: {
    backgroundColor: 'transparent',
    paddingTop: 0,
    paddingHorizontal: 0,
    paddingBottom: 0,
  },
  // Background that visually extends into/behind the glass tab bar
  overlapBackgroundWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 10, // keep below the player (player wrapper zIndex: 1000)
  },
  overlapSimpleBlur: {
    position: 'absolute',
    bottom: 0,
    borderRadius: 32,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  bottomPlayerInner: {
    maxWidth: 600,
    width: '100%',
    alignSelf: 'center',
  },
  miniPlayerShellOverride: {
    marginHorizontal: 0,
    marginVertical: 0,
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
  },
  showPlayerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    backgroundColor: 'rgba(152, 221, 228, 0.08)',
    borderRadius: 10,
    marginBottom: 2,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.15)',
  },
  showPlayerText: {
    color: '#98DDE4',
    marginLeft: 5,
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.15,
  },
  // Annotation block styles
  annotationBlockContainer: {
    backgroundColor: 'transparent',
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(152, 221, 228, 0.4)',
    paddingLeft: 16,
    paddingRight: 16,
    paddingTop: 0,
    paddingBottom: 0,
    marginBottom: 0,
    position: 'relative',
  },
  annotationReference: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(152, 221, 228, 0.12)',
  },
  annotationQuote: {
    marginRight: 8,
    marginTop: 2,
  },
  annotationReferenceText: {
    flex: 1,
    fontSize: 14,
    color: '#CCC',
    fontStyle: 'italic',
    lineHeight: 20,
  },
  annotationInput: {
    fontSize: 16,
    lineHeight: 24,
    color: '#FFFFFF',
    textAlignVertical: 'top',
    minHeight: 60,
    marginBottom: 12,
  },
  annotationActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  jumpToTextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
    gap: 4,
  },
  jumpToTextButtonText: {
    fontSize: 12,
    color: '#98DDE4',
    fontWeight: '500',
  },
  keyboardAccessory: {
    backgroundColor: 'rgba(18, 18, 20, 0.98)',
    borderTopWidth: 0,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 32,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginBottom: Platform.select({ ios: -10, default: 0 }),
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  keyboardDoneButton: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(152, 221, 228, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.35)',
    transform: [{ translateY: 6 }],
  },
  keyboardDoneText: {
    fontSize: 14,
    color: '#98DDE4',
    fontWeight: '600',
  },
});
