import React, { useState, useEffect, useCallback, useRef, useMemo, useContext } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  Pressable,
  StyleSheet,
  ActivityIndicator,
  Alert,
  TextInput,
  Modal,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  Linking,
  findNodeHandle,
  Dimensions,
  Image,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { spacing } from '../utils/responsive';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
  runOnJS,
  FadeInDown,
  FadeOutUp,
  Easing,
  useAnimatedReaction,
} from 'react-native-reanimated';
import { PanGestureHandler, PinchGestureHandler, GestureHandlerRootView } from 'react-native-gesture-handler';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';

import * as FileSystem from 'expo-file-system';
import { File, Directory, Paths } from 'expo-file-system';
import { WebView } from 'react-native-webview';
import FileViewer from 'react-native-file-viewer';
import YoutubePlayer from 'react-native-youtube-iframe';
import { useUploadPolicy } from '../contexts/UploadPolicyContext';
import { getUploadAction, saveUploadPolicy } from '../utils/uploadPolicyManager';
import Tts from 'react-native-tts-export';

// Types and configs
import { Source, SummaryNode, isApiError } from '../types';
import { AnnotationBlock, DocumentContent, deserializeDocument } from '../components/ContentBlock';
import { supabase } from '../config/supabase';

// Services
import { api } from '../services/api';
import { storageService } from '../services/storage';
import { storageSettings } from '../services/storageSettings';
import { localStorageService } from '../services/localStorage';
import { ttsSettings } from '../services/ttsSettings';

const COLLAPSED_BACKDROP_MULTIPLIER = 1.45;
const EXPANDED_BACKDROP_MULTIPLIER = 2.08;
const DEFAULT_BACKDROP_MULTIPLIER = EXPANDED_BACKDROP_MULTIPLIER;

// Components
import DocumentEditor from '../components/DocumentEditor';
import { RichDocumentEditorHandle } from '../components/RichDocumentEditor';
import AskView from '../components/AskView';
import RSVPReader from '../components/RSVPReader';
import { FocusEmptyState } from '../components/FocusEmptyState';
import AudioPlayer from '../components/AudioPlayer';
import BottomMiniPlayer from '../components/BottomMiniPlayer';
import PracticeView from '../components/PracticeView';
import { TranscriptionProgress as TranscriptionProgressComponent } from '../components/TranscriptionProgress';
import { useNavigation as useNavigationContext } from '../contexts/NavigationContext';
import { useFocusEffect } from '@react-navigation/native';
import { useAudioPlayer, type TrackMetadata } from '../services/trackPlayerService';
import TrackPlayer from 'react-native-track-player';
import { useTranscription } from '../contexts/TranscriptionContext';
import { transcriptionManager, TranscriptionProgress } from '../services/transcriptionManager';
import { transcriptionSettings } from '../services/transcriptionSettings';
import { onboardingService } from '../services/onboardingService';
import { FocusGuideContext } from '../components/OnboardingGuideWrapper';
import { showLongTranscriptionWarning } from '../utils/transcriptionWarning';
import AlmaAlert from '../components/AlmaAlert';
import HighlightedTextRenderer from '../components/HighlightedTextRenderer';
import { CreateNoteButton } from '../components/CreateNoteButton';
import { AlmaSpinner } from '../components/AlmaSpinner';
import { FloatingActionButton } from '../components/FloatingActionButton';
import { LiquidGlassView } from '@callstack/liquid-glass';
import { useBottomSpacing } from '../utils/useBottomSpacing';
import { v4 as uuidv4 } from 'uuid';

type IoniconName = keyof typeof Ionicons.glyphMap;

type ViewMode = 'reader' | 'study' | 'practice';

interface FocusScreenNewProps {
  route: any;
  navigation: any;
  onCreateAnnotation?: (annotationData: any) => void;
}

// Memoized GlassActionPill component (outside main component to prevent redefinition)
interface GlassActionPillProps {
  label: string;
  iconName: IoniconName;
  onPress: () => void;
  disabled?: boolean;
}

import { LIQUID_GLASS_AVAILABLE } from '../utils/deviceCapabilities';

const GlassActionPill = React.memo<GlassActionPillProps>(
  ({ label, iconName, onPress, disabled }) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.glassActionPillPressable,
        pressed && !disabled && styles.glassActionPillPressablePressed,
        disabled && styles.glassActionPillPressableDisabled,
      ]}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      <View style={[styles.glassActionPillBlur, { width: '100%', height: '100%', overflow: 'hidden' }]}>
        <BlurView intensity={26} tint="light" style={StyleSheet.absoluteFill} />
        <LinearGradient
          colors={['rgba(255,255,255,0.12)', 'rgba(255,255,255,0.06)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[StyleSheet.absoluteFill, { borderRadius: 24, borderWidth: 1, borderColor: 'rgba(255,255,255,0.1)' }]}
        />
        <View
          pointerEvents="none"
          style={[styles.glassActionPillContent, disabled && styles.glassActionPillContentDisabled]}
        >
          <Ionicons
            name={iconName}
            size={18}
            color={disabled ? 'rgba(255, 255, 255, 0.55)' : '#FFFFFF'}
          />
          <Text
            style={[styles.glassActionPillText, disabled && styles.glassActionPillTextDisabled]}
            numberOfLines={1}
          >
            {label}
          </Text>
        </View>
      </View>
    </Pressable>
  ),
  (prevProps, nextProps) => {
    // Custom comparison: only re-render if label, iconName, or disabled actually changed
    return (
      prevProps.label === nextProps.label &&
      prevProps.iconName === nextProps.iconName &&
      prevProps.disabled === nextProps.disabled
    );
  }
);

GlassActionPill.displayName = 'GlassActionPill';

export default function FocusScreenNew({ route, navigation, onCreateAnnotation }: FocusScreenNewProps) {

  const source: Source | undefined = route.params?.source;
  const insets = useSafeAreaInsets();
  const bottomSpacing = useBottomSpacing();
  const { setFocusHasContent, setFocusMode, activeFocusTab, setActiveFocusTab, setIsAskViewOpen, setCurrentSource, setHasTranscript, setShowTabBarBackdrop, setTabBarBackdropMultiplier } = useNavigationContext();
  const { state: audioPlayerState, loadAudio: loadAudioIntoTrackPlayer, cleanup: cleanupTrackPlayer } = useAudioPlayer();
  const { startTranscription, updateProgress, completeTranscription } = useTranscription();

  // Glass backdrop dimensions (for player background)
  const screenWidth = Dimensions.get('window').width;
  const tabBarVisualHeight = 52 + spacing(5) * 2;
  const glassWidth = Math.min(screenWidth * 0.82, screenWidth - spacing(36));
  const tabBarHorizontalInset = (screenWidth - glassWidth) / 2;
  const bottomOffset = 68;

  const [viewMode, setViewMode] = useState<ViewMode>('reader');
  const [content, setContent] = useState('');
  const [editableContent, setEditableContent] = useState('');
  const [nodes, setNodes] = useState<SummaryNode[]>([]);
  const [selectedNode, setSelectedNode] = useState<SummaryNode | null>(null);
  const [loading, setLoading] = useState(false);
  const [showRSVP, setShowRSVP] = useState(false);
  const [audioUri, setAudioUri] = useState<string | null>(null);
  const [currentSourceAudioId, setCurrentSourceAudioId] = useState<string | null>(null);
  const [documentUri, setDocumentUri] = useState<string | null>(null);
  const [documentFilename, setDocumentFilename] = useState<string | null>(null);
  const [photoPaths, setPhotoPaths] = useState<string[]>([]);
  const [showAudioPlayer, setShowAudioPlayer] = useState(false);
  const [showAskView, setShowAskView] = useState(false);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState<number | null>(null);
  const [showFullScreenPhoto, setShowFullScreenPhoto] = useState(false);

  // Smooth shared values for ask modal height animation
  const askModalHeightShared = useSharedValue(450);
  const dragStartYShared = useSharedValue(0);
  const dragStartHeightShared = useSharedValue(450);
  const [fabExpanded, setFabExpanded] = useState(false);
  const [isFabVisible, setIsFabVisible] = useState(false);
  const [isKeyboardVisible, setIsKeyboardVisible] = useState(false);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const [isRetryingTranscription, setIsRetryingTranscription] = useState(false);
  const [transcriptionMode, setTranscriptionMode] = useState<'local' | 'cloud'>('cloud');
  const focusGuideContext = useContext(FocusGuideContext);
  const hasShownGuide = useRef(false);
  const [ttsMode, setTtsMode] = useState<'local' | 'cloud'>('local');
  const [isGeneratingTTS, setIsGeneratingTTS] = useState(false);
  const [showTTSPlayer, setShowTTSPlayer] = useState(false);
  const [miniPlayerHidden, setMiniPlayerHidden] = useState(false);
  const [miniPlayerCollapsed, setMiniPlayerCollapsed] = useState(true);
  const [showSuccessBanner, setShowSuccessBanner] = useState(false);
  const [isEditMode, setIsEditMode] = useState(false);
  const [readerRenderKey, setReaderRenderKey] = useState(0);
  const [showTranscriptionWarningAlert, setShowTranscriptionWarningAlert] = useState(false);
  const [transcriptionWarningCallbacks, setTranscriptionWarningCallbacks] = useState<{
    onConfirm: () => void;
    onCancel: () => void;
  } | null>(null);
  const [showWiFiRequiredAlert, setShowWiFiRequiredAlert] = useState(false);
  const { showUploadPolicyPrompt } = useUploadPolicy();
  const previousFocusTabRef = useRef<ViewMode>(activeFocusTab);
  const restoreReaderOnReturnRef = useRef(false);
  const textInputRef = useRef<TextInput>(null);
  const scrollProgress = useSharedValue(0);
  const [estimatedReadTime, setEstimatedReadTime] = useState(0);
  const [textSelection, setTextSelection] = useState({ start: 0, end: 0 });
  const [showNoteButton, setShowNoteButton] = useState(false);
  const [annotations, setAnnotations] = useState<AnnotationBlock[]>([]);
  const [selectionMode, setSelectionMode] = useState(false);
  const [activeAnnotationId, setActiveAnnotationId] = useState<string | null>(null);
  const [showAnnotationModal, setShowAnnotationModal] = useState(false);
  const [selectedAnnotation, setSelectedAnnotation] = useState<AnnotationBlock | null>(null);
  // Cache the last non-empty selection so tapping the floating button still works
  const lastSelectionRef = useRef<{ start: number; end: number }>({ start: 0, end: 0 });
  // Ref to Study editor
  const docEditorRef = useRef<RichDocumentEditorHandle | null>(null);
  // Pending annotation to create when Study editor mounts
  const pendingAnnotationRef = useRef<any | null>(null);
  const pendingStudyScrollRef = useRef<string | null>(null);
  const pendingReaderScrollRef = useRef<string | null>(null);
  const readerScrollRef = useRef<ScrollView | null>(null);
  const annotationSegmentRefs = useRef<Map<string, any>>(new Map());
  const [lineLayouts, setLineLayouts] = useState<Array<{ start: number; end: number; y: number; height: number; x?: number; width?: number }>>([]);
  const textLayerWrapperRef = useRef<any>(null);
  const [textWrapperOffsetY, setTextWrapperOffsetY] = useState(0);
  const [miniPlayerMetadata, setMiniPlayerMetadata] = useState<TrackMetadata | null>(null);

  const overlapGlassHeight = useMemo(
    () => Math.round(tabBarVisualHeight * (miniPlayerCollapsed ? COLLAPSED_BACKDROP_MULTIPLIER : EXPANDED_BACKDROP_MULTIPLIER)),
    [tabBarVisualHeight, miniPlayerCollapsed]
  );

  // Animated style for progress bar
  const progressBarAnimatedStyle = useAnimatedStyle(() => ({
    width: `${scrollProgress.value * 100}%`,
  }));

  // Audio/TTS player availability & visibility controls
  const playerAvailable =
    (((source?.type === 'audio' && !!audioUri) || showTTSPlayer) && audioPlayerState.isLoaded);
  const hasBottomPlayer = playerAvailable && !showAskView && !miniPlayerHidden;
  const shouldShowRevealButton = playerAvailable && !showAskView && miniPlayerHidden;

  // DEBUG: Listen for TTS export events
  useEffect(() => {
    const listener = Tts.addEventListener('tts-export', (event: any) => {
      console.log('📊 [TTS Export Debug]', JSON.stringify(event, null, 2));
    });
    return () => {
      if (listener && typeof listener.remove === 'function') {
        listener.remove();
      }
    };
  }, []);

  // Show focus guide tooltip on first source open
  useEffect(() => {
    const checkShowGuide = async () => {
      if (!source || hasShownGuide.current) return;

      const hasCreatedFirstSource = await onboardingService.hasCreatedFirstSource();
      if (!hasCreatedFirstSource) return; // Not during onboarding

      const focusGuideCompleted = await onboardingService.hasCompletedFocusGuide();
      if (focusGuideCompleted) return; // Already shown

      const welcomeGuideCompleted = await onboardingService.hasCompletedGuide();
      if (!welcomeGuideCompleted) return; // Wait for welcome guide to complete

      // Small delay to let the screen settle
      setTimeout(() => {
        focusGuideContext?.setShowFocusGuide(true);
        hasShownGuide.current = true;
      }, 800);
    };

    checkShowGuide();
  }, [source]);

  // Register tab navigation handler with context
  useEffect(() => {
    focusGuideContext?.setTabNavigationHandler?.((tab) => {
      setViewMode(tab);
    });
  }, [focusGuideContext]);

  useEffect(() => {
    setMiniPlayerCollapsed(true);
    if (!playerAvailable) {
      setMiniPlayerHidden(false);
    }
  }, [playerAvailable]);

  // Reset player when source changes to prevent playing old audio
  useEffect(() => {
    const resetPlayer = async () => {
      try {
        console.log('🔄 [FOCUS] Source changed, resetting player...');
        // Stop any current playback
        await TrackPlayer.stop();
        // Reset the queue completely
        await TrackPlayer.reset();
        // Reset TTS player state
        setShowTTSPlayer(false);
        setIsGeneratingTTS(false);
        console.log('✅ [FOCUS] Player reset complete');
      } catch (error) {
        console.warn('⚠️ [FOCUS] Error resetting player on source change:', error);
      }
    };

    // Only reset if we have a source (not on initial mount)
    if (source?.id) {
      resetPlayer();
    }
  }, [source?.id]); // Trigger whenever source.id changes

  // Hide tab bar backdrop when MiniPlayer is visible (player sits above tab bar)
  useEffect(() => {
    if (hasBottomPlayer) {
      // Don't show backdrop when player is visible - let player sit cleanly above tab bar
      setShowTabBarBackdrop(false);
    } else {
      // Backdrop will be controlled by other components (like RichDocumentEditor)
      // Reset to false on cleanup
      setShowTabBarBackdrop(false);
    }

    return () => setShowTabBarBackdrop(false);
  }, [hasBottomPlayer, setShowTabBarBackdrop]);

  useEffect(() => {
    if (hasBottomPlayer) {
      setTabBarBackdropMultiplier(
        miniPlayerCollapsed ? COLLAPSED_BACKDROP_MULTIPLIER : EXPANDED_BACKDROP_MULTIPLIER
      );
    } else {
      setTabBarBackdropMultiplier(DEFAULT_BACKDROP_MULTIPLIER);
    }

    return () => setTabBarBackdropMultiplier(DEFAULT_BACKDROP_MULTIPLIER);
  }, [hasBottomPlayer, miniPlayerCollapsed, setTabBarBackdropMultiplier]);

  // Calculate estimated read time (average reading speed: 200-250 words per minute)
  const calculateReadTime = (text: string) => {
    // Add null safety to prevent crashes
    if (!text || typeof text !== 'string' || text.trim().length === 0) return 0;

    // Count words (split by whitespace and filter empty strings)
    const words = text.trim().split(/\s+/).filter(word => word.length > 0);
    const wordCount = words.length;

    // Average reading speed: 225 words per minute
    const wordsPerMinute = 225;
    const minutes = wordCount / wordsPerMinute;

    return Math.ceil(minutes);
  };

  // Handle text selection
  const handleTextSelection = (event: any) => {
    const { start, end } = event.nativeEvent.selection;
    setTextSelection({ start, end });
    const hasSelection = start !== end;
    if (hasSelection) {
      // Remember this range for the note action
      lastSelectionRef.current = { start, end };
    }
    setShowNoteButton(hasSelection);
  };

  // Create annotation from selected text
  const handleCreateAnnotation = (): boolean => {
    // Use the current selection if non-empty, otherwise fall back to the last cached selection
    const range = (textSelection.start !== textSelection.end)
      ? textSelection
      : lastSelectionRef.current;

    if (!range || range.start === range.end) {
      return false;
    }

    const selectedText = editableContent.substring(range.start, range.end);
    if (!selectedText.trim()) {
      return false;
    }

    // Get first 10 words for preview
    const words = selectedText.trim().split(/\s+/);
    const preview = words.slice(0, 10).join(' ');
    const annotationId = `annotation-${uuidv4()}`;
    const blockId = `annotation-block-${uuidv4()}`;

    const annotationData = {
      referenceText: preview,
      fullReferenceText: selectedText,
      startPosition: range.start,
      endPosition: range.end,
      content: '',
      annotationId,
      blockId,
      createdAt: new Date().toISOString(),
    };

    // Clear selection
    setTextSelection({ start: 0, end: 0 });
    setShowNoteButton(false);

    // Queue creation and switch to Study tab; the effect below will finalize creation
    pendingAnnotationRef.current = annotationData;
    setActiveFocusTab('study');
    return true;
  };

  const enterSelectionMode = useCallback((startIndex?: number) => {
    // Just enter selection mode, let the user select text themselves
    setTextSelection({ start: 0, end: 0 });
    lastSelectionRef.current = { start: 0, end: 0 };
    setShowNoteButton(false);
    setSelectionMode(true);

    // Focus the TextInput so user can double-tap to select
    setTimeout(() => {
      textInputRef.current?.focus();
    }, 50);
  }, []);

  useEffect(() => {
    let isActive = true;

    const loadAnnotationsForSource = async () => {
      if (!source) {
        if (isActive) {
          setAnnotations([]);
          setShowNoteButton(false);
          setSelectionMode(false);
          setActiveAnnotationId(null);
        }
        return;
      }

      setAnnotations([]);
      setShowNoteButton(false);
      setSelectionMode(false);
      setActiveAnnotationId(null);

      const applyDocumentAnnotations = (document: DocumentContent | null) => {
        if (!isActive || !document) {
          return;
        }

        const annotationBlocks = document.blocks.filter(
          (block): block is AnnotationBlock => block.type === 'annotation'
        );
        setAnnotations(annotationBlocks);
      };

      try {
        const serialized = await localStorageService.loadSourceDocument(source.id);
        if (serialized) {
          const document = deserializeDocument(serialized);
          applyDocumentAnnotations(document);
          return;
        }
      } catch (error) {
        console.warn('[FocusScreen] Failed to load local document for source', source.id, error);
      }

      try {
        await storageSettings.loadSettings();
        if (storageSettings.isLocalOnly()) {
          return;
        }

        const userId = await storageService.getUserId();
        if (!userId) {
          return;
        }

        const documentPath = `${userId}/documents/${source.id}.json`;
        const { data, error } = await storageService.getFileSignedUrl('alma-uploads', documentPath);
        if (error || !data?.signedUrl) {
          return;
        }

        const response = await fetch(data.signedUrl);
        if (!response.ok) {
          return;
        }

        const serialized = await response.text();
        const document = deserializeDocument(serialized);
        await localStorageService.saveSourceDocument(source.id, serialized);

        applyDocumentAnnotations(document);
      } catch (error) {
        console.warn('[FocusScreen] Failed to load cloud document for source', source.id, error);
      }
    };

    loadAnnotationsForSource();

    return () => {
      isActive = false;
    };
  }, [source?.id]);

  // When switching to Study, wait for editor to mount then create the block
  useEffect(() => {
    if (activeFocusTab === 'study' && pendingAnnotationRef.current) {
      const data = pendingAnnotationRef.current;
      // next tick to ensure mount
      const t = setTimeout(() => {
        try {
          docEditorRef.current?.createAnnotation(data);
        } finally {
          pendingAnnotationRef.current = null;
        }
      }, 0);
      return () => clearTimeout(t);
    }

    if (activeFocusTab === 'study' && pendingStudyScrollRef.current) {
      const annotationId = pendingStudyScrollRef.current;
      const timeout = setTimeout(() => {
        if (docEditorRef.current) {
          docEditorRef.current.scrollToAnnotation(annotationId);
          pendingStudyScrollRef.current = null;
        }
      }, 400);
      return () => clearTimeout(timeout);
    }

    if (activeFocusTab === 'reader' && pendingReaderScrollRef.current) {
      const annotationId = pendingReaderScrollRef.current;
      const timeout = setTimeout(() => {
        scrollReaderToAnnotation(annotationId);
        pendingReaderScrollRef.current = null;
      }, 120);
      return () => clearTimeout(timeout);
    }
  }, [activeFocusTab]);

  useEffect(() => {
    if (activeAnnotationId && !annotations.some(item => item.annotationId === activeAnnotationId)) {
      setActiveAnnotationId(null);
    }
  }, [annotations, activeAnnotationId]);

  useEffect(() => {
    if (activeFocusTab !== 'reader') {
      setSelectionMode(false);
      setShowNoteButton(false);
    }
  }, [activeFocusTab]);

  useEffect(() => {
    if (selectionMode) {
      annotationSegmentRefs.current.clear();
      setActiveAnnotationId(null);
    }
  }, [selectionMode]);

  // Handle annotation press from highlighted text
  const handleAnnotationPress = (annotation: AnnotationBlock) => {
    setSelectedAnnotation(annotation);
    setShowAnnotationModal(true);
  };

  const handleJumpToNoteInStudy = async () => {
    if (selectedAnnotation) {
      // Flush any pending saves before jumping
      await docEditorRef.current?.flushPendingSaves();

      setActiveAnnotationId(selectedAnnotation.annotationId);
      pendingStudyScrollRef.current = selectedAnnotation.annotationId;
      setShowAnnotationModal(false);
      setActiveFocusTab('study');
    }
  };

  // Handle annotation creation from DocumentEditor (for highlighting in reader)
  const handleAnnotationCreatedInEditor = (annotationBlock: AnnotationBlock) => {
    setAnnotations(prev => {
      const existingIndex = prev.findIndex(item => item.annotationId === annotationBlock.annotationId);
      if (existingIndex >= 0) {
        const updated = [...prev];
        updated[existingIndex] = annotationBlock;
        return updated;
      }
      return [...prev, annotationBlock];
    });
  };

  const handleDocumentChange = useCallback((document: DocumentContent) => {
    annotationSegmentRefs.current.clear();
    const annotationBlocks = document.blocks.filter(
      (block): block is AnnotationBlock => block.type === 'annotation'
    );
    setAnnotations(annotationBlocks);
  }, []);

  const scrollReaderToAnnotation = (annotationId: string) => {
    const scrollRef = readerScrollRef.current;
    const annotation = annotations.find(a => a.annotationId === annotationId);

    if (!scrollRef || !annotation) return;

    // Find the first line intersecting this annotation
    const targetLine = lineLayouts.find(ln => Math.max(ln.start, annotation.startPosition) < Math.min(ln.end, annotation.endPosition));
    if (!targetLine) return;

    const y = Math.max(textWrapperOffsetY + targetLine.y - 80, 0);
    scrollRef.scrollTo({ y, animated: true });
    setActiveAnnotationId(annotationId);
  };

  const handleJumpToHighlight = (annotationId: string) => {
    pendingReaderScrollRef.current = annotationId;
    setActiveFocusTab('reader');
  };

  const handleNoteButtonPress = () => {
    const created = handleCreateAnnotation();
    if (!created) {
      Alert.alert('Select Text', 'Highlight some text to attach a note.');
    }
  };

  const handleMeasuredTextLayout = (e: any) => {
    const lines = e?.nativeEvent?.lines || [];
    let acc = 0;
    const layouts = lines.map((l: any) => {
      const len = l.text?.length || 0;
      const start = acc;
      const end = acc + len;
      acc = end;
      return { start, end, y: l.y ?? 0, height: l.height ?? 0, x: l.x ?? 0, width: l.width ?? undefined };
    });
    setLineLayouts(layouts);
  };

  // Undo/Redo state (local only)
  const [history, setHistory] = useState<string[]>([]);
  const [historyIndex, setHistoryIndex] = useState(-1);
  const [lastSavedContent, setLastSavedContent] = useState('');

  // Animation values for smooth transitions
  const tabTransition = useSharedValue(0);
  const fadeAnimation = useSharedValue(1);
  const scrollY = useSharedValue(0);
  const fabOpacity = useSharedValue(0);
  const fabScale = useSharedValue(0.8);
  const fabExpansion = useSharedValue(0);

  // Action pills animation values - individual pill animations for stagger effect
  const pill1Opacity = useSharedValue(1);
  const pill1Scale = useSharedValue(1);
  const pill1TranslateX = useSharedValue(0);
  const pill1TranslateY = useSharedValue(0);

  const pill2Opacity = useSharedValue(1);
  const pill2Scale = useSharedValue(1);
  const pill2TranslateX = useSharedValue(0);
  const pill2TranslateY = useSharedValue(0);

  const pill3Opacity = useSharedValue(1);
  const pill3Scale = useSharedValue(1);
  const pill3TranslateX = useSharedValue(0);
  const pill3TranslateY = useSharedValue(0);

  const pill4Opacity = useSharedValue(1);
  const pill4Scale = useSharedValue(1);
  const pill4TranslateX = useSharedValue(0);
  const pill4TranslateY = useSharedValue(0);

  // Button position animation based on audio player collapse/expand
  const buttonBottomOffset = useSharedValue(104);

  useEffect(() => {
    if (source) {
      // Clear audio when switching sources to prevent cross-source audio playback
      setAudioUri(null);
      setCurrentSourceAudioId(null);
      setMiniPlayerMetadata(null);
      restoreReaderOnReturnRef.current = false;

      loadContent();
      loadTranscriptionSettings();
      loadTTSSettings();
      setFocusHasContent(true); // Hide main tab bar when there's content
      setCurrentSource(source); // Set current source for tab bar checks
      // Don't reset TTS/Audio player states - let them persist across tab switches

      // Show success banner if navigated from AddContent
      if (route.params?.showSuccessBanner) {
        setShowSuccessBanner(true);
        const timer = setTimeout(() => {
          setShowSuccessBanner(false);
        }, 2200);
        return () => clearTimeout(timer);
      }
    } else {
      setFocusHasContent(false); // Show main tab bar when no content
      setCurrentSource(null);
      setHasTranscript(false);
      setShowTTSPlayer(false); // Reset TTS player when no content
      setShowAudioPlayer(false); // Reset audio player when no content
      setAudioUri(null);
      setCurrentSourceAudioId(null);
      setMiniPlayerMetadata(null);
      restoreReaderOnReturnRef.current = false;
    }
  }, [source, route.params?.showSuccessBanner, setFocusHasContent, setCurrentSource, setHasTranscript]);

  const loadTranscriptionSettings = async () => {
    try {
      await transcriptionSettings.loadSettings();
      const mode = transcriptionSettings.getMode();
      setTranscriptionMode(mode);
    } catch (error) {
      console.error('Failed to load transcription settings:', error);
    }
  };

  const loadTTSSettings = async () => {
    try {
      await ttsSettings.loadSettings();
      const mode = ttsSettings.getMode();
      setTtsMode(mode);
    } catch (error) {
      console.error('Failed to load TTS settings:', error);
    }
  };

  // Handle screen focus/blur and mode switching
  useFocusEffect(
    useCallback(() => {
      // When screen comes into focus
      if (source) {
        setFocusMode('focus'); // Switch to focus mode
        setActiveFocusTab('reader'); // Default to reader tab
      } else {
        setFocusMode('main'); // Switch to main mode when no content
      }

      // Cleanup when screen loses focus (e.g., navigating back to Library)
      return () => {
        setFocusMode('main'); // Always return to main mode when leaving focus screen

        // Clean up audio player completely when leaving the screen
        cleanupTrackPlayer().catch((error) => {
          console.warn('⚠️ [FOCUS] Failed to cleanup audio on screen blur:', error);
        });

        // Reset all audio-related UI state
        setShowTTSPlayer(false);
        setShowAudioPlayer(false);
        setIsGeneratingTTS(false);
        setMiniPlayerHidden(false);
        setMiniPlayerCollapsed(true);
      };
    }, [source, setFocusMode, setActiveFocusTab, cleanupTrackPlayer])
  );

  // Sync viewMode with activeFocusTab
  useEffect(() => {
    setViewMode(activeFocusTab);
  }, [activeFocusTab]);

  useEffect(() => {
    const previousTab = previousFocusTabRef.current;
    let isCancelled = false;

    const resetAudioState = () => {
      if (isCancelled) {
        return;
      }

      setShowTTSPlayer(false);
      setShowAudioPlayer(false);
      setIsGeneratingTTS(false);
      setMiniPlayerHidden(false);
      setMiniPlayerCollapsed(true);
    };

    if (previousTab === 'reader' && previousTab !== activeFocusTab) {
      restoreReaderOnReturnRef.current = true;
    }

    if (activeFocusTab === 'reader' && previousTab !== 'reader') {
      setReaderRenderKey((key) => key + 1);
    }

    if (previousTab && previousTab !== activeFocusTab) {
      (async () => {
        try {
          await cleanupTrackPlayer();
        } catch (error) {
          console.warn('⚠️ [FOCUS] Failed to cleanup audio on tab change:', error);
        } finally {
          resetAudioState();
        }
      })();
    }

    previousFocusTabRef.current = activeFocusTab;

    return () => {
      isCancelled = true;
    };
  }, [activeFocusTab, cleanupTrackPlayer]);

  useEffect(() => {
    const shouldRestoreReaderAudio =
      restoreReaderOnReturnRef.current &&
      activeFocusTab === 'reader' &&
      source?.type === 'audio' &&
      audioUri &&
      miniPlayerMetadata &&
      !audioPlayerState.isLoaded &&
      !isGeneratingTTS;

    if (!shouldRestoreReaderAudio) {
      return;
    }

    let cancelled = false;

    (async () => {
      try {
        await loadAudioIntoTrackPlayer(audioUri, miniPlayerMetadata);
        if (!cancelled) {
          console.log('🔄 [FOCUS] Restored reader audio after tab switch');
        }
      } catch (error) {
        if (!cancelled) {
          console.warn('⚠️ [FOCUS] Failed to restore reader audio:', error);
        }
      }
      if (!cancelled) {
        restoreReaderOnReturnRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    activeFocusTab,
    audioUri,
    audioPlayerState.isLoaded,
    isGeneratingTTS,
    loadAudioIntoTrackPlayer,
    miniPlayerMetadata,
    source?.type,
  ]);

  // Keyboard listeners
  useEffect(() => {
    const keyboardWillShow = Keyboard.addListener('keyboardWillShow', (e) => {
      setIsKeyboardVisible(true);
      setKeyboardHeight(e.endCoordinates.height);
    });
    const keyboardWillHide = Keyboard.addListener('keyboardWillHide', () => {
      setIsKeyboardVisible(false);
      setKeyboardHeight(0);
    });

    return () => {
      keyboardWillShow.remove();
      keyboardWillHide.remove();
    };
  }, []);

  // Animate button position based on audio player collapse/expand
  useEffect(() => {
    if (!hasBottomPlayer) return;

    const targetOffset = miniPlayerCollapsed ? 104 : 145;
    buttonBottomOffset.value = withTiming(targetOffset, {
      duration: 300,
      easing: Easing.out(Easing.cubic),
    });
  }, [miniPlayerCollapsed, hasBottomPlayer, buttonBottomOffset]);

  const loadContent = async () => {
    if (!source) return;

    setLoading(true);
    try {
      let content = '';

      // Reset content-related states
      setPhotoPaths([]);
      setAudioUri(null);
      setDocumentUri(null);

      // Store source ID to detect if source changes during async operations
      const sourceIdAtLoad = source.id;

      // Load audio URL if this is an audio source
      if (source.type === 'audio' && source.audio_content_id) {
        try {
          // Try local first
          let audioPath = await localStorageService.getAudioPath(source);

          if (audioPath) {
            const audioFile = new File(audioPath);
            if (!audioFile.exists) {
              audioPath = null; // File doesn't exist locally
            }
          }

          // If not found locally, try downloading from cloud
          if (!audioPath) {
            console.log('🔄 [FOCUS] Audio not found locally, attempting cloud download...');
            try {
              // Always download audio from cloud - storage mode only affects saving, not viewing
              audioPath = await storageService.downloadAudioById(source.audio_content_id);
              console.log('✅ [FOCUS] Audio downloaded from cloud:', audioPath);
            } catch (downloadError) {
              console.warn('⚠️ [FOCUS] Failed to download audio from cloud:', downloadError);
            }
          }

          if (audioPath) {
            // Auto-load audio into TrackPlayer for MiniPlayer
            try {
              await loadAudioIntoTrackPlayer(audioPath, {
                title: 'Audio Recording',
                artist: 'Alma',
                album: 'Study Session',
              });

              // Only update audio URI if source hasn't changed during loading
              if (sourceIdAtLoad === source.id) {
                setAudioUri(audioPath);
                setCurrentSourceAudioId(source.id);
                setMiniPlayerMetadata({
                  title: 'Audio Recording',
                  artist: 'Alma',
                  album: 'Study Session',
                });
                console.log('✅ [FOCUS] Audio loaded into TrackPlayer for source:', source.id);
              } else {
                console.log('⚠️ [FOCUS] Source changed during audio load, discarding old audio');
              }
            } catch (error) {
              console.error('❌ [FOCUS] Failed to load audio into TrackPlayer:', error);
              // Clear audio on error to prevent stale audio from playing
              if (sourceIdAtLoad === source.id) {
                setAudioUri(null);
                setCurrentSourceAudioId(null);
                setMiniPlayerMetadata(null);
                restoreReaderOnReturnRef.current = false;
              }
            }
          }
        } catch (error) {
          console.warn('Failed to load audio:', error);
        }
      }

      // Load document file from local storage only
      if (source.document_content_id) {
        try {
          const documentPath = await localStorageService.getDocumentPath(source);

          if (documentPath) {
            setDocumentUri(documentPath);
            // Use original filename if available, otherwise construct from title
            const filename = source.original_document_filename || (() => {
              const extension = source.document_mime_type?.includes('pdf') ? '.pdf'
                : source.document_mime_type?.includes('word') ? '.docx'
                  : source.document_mime_type?.includes('presentation') ? '.pptx'
                    : source.document_mime_type?.includes('text') ? '.txt'
                      : '';
              return `${source.title}${extension}`;
            })();
            setDocumentFilename(filename);
            console.log('✅ [FOCUS] Document loaded from local storage:', documentPath);
          } else {
            console.log('⚠️ [FOCUS] Document not found locally');
          }
        } catch (error) {
          console.warn('Failed to load document:', error);
        }
      }

      // Load photos if this is a photo source
      if (source.type === 'photo' && source.photo_content_ids && source.photo_content_ids.length > 0) {
        try {
          console.log(`📸 [FOCUS] Loading ${source.photo_content_ids.length} photos`);
          const photoPaths: string[] = [];

          for (const photoContentId of source.photo_content_ids) {
            try {
              const photoPath = await localStorageService.getPhotoPath(photoContentId);
              if (photoPath) {
                photoPaths.push(photoPath);
                console.log(`✅ [FOCUS] Photo loaded: ${photoContentId}`);
              }
            } catch (error) {
              console.warn(`⚠️ [FOCUS] Failed to load photo ${photoContentId}:`, error);
            }
          }

          if (photoPaths.length > 0 && sourceIdAtLoad === source.id) {
            setPhotoPaths(photoPaths);
            console.log(`✅ [FOCUS] ${photoPaths.length} photos loaded`);
          }
        } catch (error) {
          console.warn('Failed to load photos:', error);
        }
      }

      // Load text content for non-photo sources
      // For audio sources, only load if they have a transcript (content_id exists)
      const shouldLoadTextContent = source.type !== 'photo' && (source.type !== 'audio' || source.content_id);

      if (shouldLoadTextContent || source.type === 'audio') {
        // For audio sources, always check metadata to see if a transcript was added
        // Load text content - try local first, then cloud
        try {
          console.log('📥 [FOCUS] Loading source content for:', source.id, '(type:', source.type, ')');

          // ALWAYS check local metadata first to get the latest content_id
          // This ensures we pick up any content_id that was added after transcription
          let sourceContentId = source.content_id;
          try {
            const localSourceMetadata = await localStorageService.loadSourceMetadata(source.id);
            if (localSourceMetadata?.content_id) {
              console.log('📋 [FOCUS] Found content_id in local metadata:', localSourceMetadata.content_id.substring(0, 16) + '...');
              sourceContentId = localSourceMetadata.content_id;
              // Also update the source object in memory so it has the latest content_id
              source.content_id = sourceContentId;
            }
          } catch (error) {
            // Ignore metadata load errors, continue with source.content_id
          }

          // For audio sources without content_id, skip the rest of content loading
          if (source.type === 'audio' && !sourceContentId) {
            console.log('⏭️ [FOCUS] Audio source has no transcript yet, skipping text content loading');
          } else {

            // Try local first if content_id exists
            if (sourceContentId) {
              try {
                console.log('💾 [FOCUS] Attempting to load from local storage:', sourceContentId.substring(0, 16) + '...');
                content = await storageService.downloadContentById(sourceContentId);
                console.log(`✅ [FOCUS] Content loaded from local storage (${content.length} chars)`);
              } catch (localError) {
                console.warn('⚠️ [FOCUS] Failed to load from local storage, trying cloud:', localError);
                content = '';
              }
            }

            // If local failed or no content_id, try cloud
            if (!content) {
              const userId = await storageService.getUserId();
              const sourcePath = `${userId}/sources/${source.id}.txt`;
              console.log('☁️ [FOCUS] Attempting cloud download from fixed path:', sourcePath);

              const { data: urlData, error: urlError } = await supabase.storage
                .from('alma-uploads')
                .createSignedUrl(sourcePath, 60);

              if (!urlError && urlData?.signedUrl) {
                console.log('🔗 [FOCUS] Got signed URL, fetching content...');
                const response = await fetch(urlData.signedUrl);
                if (response.ok) {
                  content = await response.text();
                  console.log(`✅ [FOCUS] Cloud content loaded successfully (${content.length} chars)`);

                  // Sync to local storage
                  try {
                    console.log('💾 [FOCUS] Syncing content to local storage...');
                    const { contentId } = await localStorageService.storeTextContent(content, 'text/plain');
                    console.log(`✅ [FOCUS] Content synced to local with ID: ${contentId.substring(0, 16)}...`);

                    // Update source metadata with content_id
                    source.content_id = contentId;
                    await localStorageService.saveSourceMetadata(source);
                    console.log(`✅ [FOCUS] Updated local metadata with content_id`);
                  } catch (syncError) {
                    console.warn('⚠️ [FOCUS] Failed to sync content to local storage:', syncError);
                    // Still have content loaded, so continue
                  }
                } else {
                  console.warn('⚠️ [FOCUS] Fetch response not OK:', response.status);
                }
              } else {
                console.warn('⚠️ [FOCUS] Failed to create signed URL:', urlError?.message);
              }
            }

            // Last fallback - don't set placeholder text for audio sources
            if (!content) {
              console.warn('❌ [FOCUS] No content available from any source');
              if (source.type !== 'audio' && source.type !== 'photo') {
                content = 'No content available';
              }
            }
          } // Close the else block for audio sources with content_id
        } catch (error) {
          console.error('❌ [FOCUS] Failed to load source content:', error);
          if (source.type !== 'audio' && source.type !== 'photo') {
            content = 'Content unavailable';
          }
        }
      } // Close the if statement for loading text content

      setContent(content || '');
      setEditableContent(content || '');
      // Initialize undo/redo history
      setHistory([content || '']);
      setHistoryIndex(0);
      setLastSavedContent(content || '');

      // Fetch favicon and webpage title for URL sources if not already present
      if (source.type === 'url' && source.original_url && (!source.webpage_title || !source.favicon_url)) {
        try {
          console.log('🌐 [FOCUS] Fetching webpage metadata for:', source.original_url);
          const response = await fetch(source.original_url, {
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; AlmaApp/1.0)',
            },
          });

          if (response.ok) {
            const html = await response.text();

            // Extract title from <title> tag
            let pageTitle = source.title;
            const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
            if (titleMatch && titleMatch[1]) {
              pageTitle = titleMatch[1].trim();
              source.webpage_title = pageTitle;
            }

            // Extract favicon
            let faviconUrl: string | undefined;
            const faviconPatterns = [
              /<link[^>]*rel=["']apple-touch-icon["'][^>]*href=["']([^"']+)["']/i,
              /<link[^>]*rel=["']icon["'][^>]*href=["']([^"']+)["']/i,
              /<link[^>]*rel=["']shortcut icon["'][^>]*href=["']([^"']+)["']/i,
              /<meta[^>]*property=["']og:image["'][^>]*content=["']([^"']+)["']/i,
            ];

            for (const pattern of faviconPatterns) {
              const match = html.match(pattern);
              if (match && match[1]) {
                let url = match[1];
                // Convert relative URL to absolute
                if (!url.startsWith('http')) {
                  const urlObj = new URL(source.original_url);
                  if (url.startsWith('/')) {
                    url = `${urlObj.protocol}//${urlObj.host}${url}`;
                  } else {
                    url = `${urlObj.protocol}//${urlObj.host}/${url}`;
                  }
                }
                faviconUrl = url;
                break;
              }
            }

            // Fallback to common favicon location
            if (!faviconUrl) {
              const urlObj = new URL(source.original_url);
              faviconUrl = `${urlObj.protocol}//${urlObj.host}/favicon.ico`;
            }

            source.favicon_url = faviconUrl;
            console.log('✅ [FOCUS] Fetched webpage metadata - Title:', pageTitle, 'Favicon:', faviconUrl);
          }
        } catch (error) {
          console.warn('⚠️ [FOCUS] Failed to fetch webpage metadata:', error);
          // Continue without metadata - it's not critical
        }
      }

      // Calculate estimated read time
      const readTime = calculateReadTime(content || '');
      setEstimatedReadTime(readTime);

      // Update transcript status for audio sources
      if (source.type === 'audio') {
        setHasTranscript(!!(content && content.trim()));
      } else {
        setHasTranscript(true); // Non-audio sources always have content
      }
    } catch (error) {
      console.error('Failed to load content:', error);
      Alert.alert('Error', 'Unable to load content. Please try again.');
      if (source.type !== 'audio') {
        setContent('Content is currently unavailable');
        setEditableContent('Content is currently unavailable');
      } else {
        setContent('');
        setEditableContent('');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleTabChange = (newMode: ViewMode) => {
    // The tab change is now handled by the glass tab bar through activeFocusTab
    // This function is kept for compatibility but the actual switching happens via context
    setActiveFocusTab(newMode);
  };

  const handleOpenDocument = async () => {
    if (!documentUri) return;

    try {
      await FileViewer.open(documentUri, {
        showOpenWithDialog: false,
        showAppsSuggestions: false,
      });
    } catch (error) {
      console.error('Failed to open document:', error);
      Alert.alert('Error', 'Unable to open document. Please try again.');
    }
  };

  // Handle content change with history tracking (by word)
  const handleContentChange = (newContent: string) => {
    setEditableContent(newContent);

    // Check if a word boundary was crossed (space, newline, or punctuation added)
    const lastChar = newContent.slice(-1);
    const isWordBoundary = /[\s,.!?;:]/.test(lastChar);

    // Also check if content was deleted significantly (more than 1 char)
    const lengthDiff = Math.abs(newContent.length - lastSavedContent.length);
    const significantChange = lengthDiff > 1;

    // Save to history on word boundary or significant change
    if (isWordBoundary || significantChange) {
      // Only add if content actually changed from last saved state
      if (newContent !== lastSavedContent) {
        const newHistory = history.slice(0, historyIndex + 1);
        newHistory.push(newContent);
        setHistory(newHistory);
        setHistoryIndex(newHistory.length - 1);
        setLastSavedContent(newContent);
      }
    }
  };

  // Handle Listen button press - generate TTS and load into TrackPlayer
  const handleListenPress = useCallback(async () => {
    console.log('🎵 [TTS] handleListenPress called');
    console.log('🎵 [TTS] selectedNode:', selectedNode ? 'exists' : 'null');
    console.log('🎵 [TTS] editableContent length:', editableContent?.length || 0);
    console.log('🎵 [TTS] content length:', content?.length || 0);
    
    // Use content as fallback if editableContent is empty
    let textToSpeak = selectedNode ? selectedNode.text : (editableContent || content);
    
    // If still empty, try to load content directly from source
    if ((!textToSpeak || !textToSpeak.trim()) && source?.content_id) {
      console.log('⚠️ [TTS] Content state is empty, loading directly from storage...');
      try {
        textToSpeak = await storageService.downloadContentById(source.content_id);
        console.log('✅ [TTS] Loaded content directly:', textToSpeak?.length || 0, 'chars');
      } catch (error) {
        console.error('❌ [TTS] Failed to load content directly:', error);
      }
    }
    
    console.log('🎵 [TTS] Text to speak length:', textToSpeak?.length || 0);
    if (!textToSpeak || !textToSpeak.trim()) {
      console.log('⚠️ [TTS] No text to speak, returning early');
      return;
    }

    setIsGeneratingTTS(true);

    try {
      if (ttsMode === 'cloud') {
        // Cloud TTS
        console.log('🎵 [TTS] Using cloud TTS for text synthesis');
        const settings = ttsSettings.getSettings();
        const result = await api.synthesizeSpeech(
          textToSpeak,
          settings.voice as any,
          settings.speed,
          source?.id,
          ttsSettings.getVoicesArray(settings.voice as any)
        );

        if (isApiError(result)) {
          throw new Error(result.error);
        }

        if (source && result.hash) {
          const format = result.format || 'mp3';
          const newFileName = `${result.hash}.${format}`;
          if (source.tts_audio !== newFileName) {
            const updatedSource = { ...source, tts_audio: newFileName };
            navigation.setParams({ source: updatedSource });
            setCurrentSource(updatedSource);
          }
        }

        // The result.audio is a data URL - convert to temporary file for TrackPlayer
        const audioUrl = result.audio;
        console.log('🎵 [TTS] Audio URL type: data URL');

        // Convert data URL to temporary file
        let tempFileUrl: string;
        try {
          const base64Data = audioUrl.includes(',') ? audioUrl.split(',')[1] : null;
          if (!base64Data) {
            throw new Error('Invalid data URL format');
          }

          const filename = `tts_${Date.now()}.mp3`;
          const filePath = `${Paths.document.uri}${filename}`;

          // Write base64 data to temporary file using new API
          const audioFile = new File(filePath);
          await audioFile.write(base64Data, { encoding: 'base64' });

          tempFileUrl = filePath;
          console.log('🎵 [TTS] Created temporary file:', tempFileUrl);
        } catch (error) {
          console.error('❌ [TTS] Failed to create temp file:', error);
          throw new Error('Failed to process TTS audio');
        }

        // Load the temporary file into TrackPlayer
        await loadAudioIntoTrackPlayer(tempFileUrl, {
          title: 'Text-to-Speech',
          artist: 'Alma',
          album: 'Study Session',
        });

        // Wait for duration to be detected before starting playback
        let attempts = 0;
        const maxAttempts = 20; // 2 seconds max wait

        const waitForDuration = async (): Promise<boolean> => {
          while (attempts < maxAttempts) {
            try {
              const duration = await TrackPlayer.getDuration();
              if (duration && duration > 0) {
                console.log('🎵 [TTS] Duration detected:', duration);
                return true;
              }
            } catch (error) {
              console.warn('⚠️ [TTS] Error checking duration:', error);
            }

            attempts++;
            await new Promise(resolve => setTimeout(resolve, 100));
          }
          console.warn('⚠️ [TTS] Could not detect duration, proceeding anyway');
          return false;
        };

        const durationDetected = await waitForDuration();

        if (durationDetected) {
          // Auto-start playback after duration is detected
          setTimeout(async () => {
            try {
              await TrackPlayer.play();
              setShowTTSPlayer(true);
              console.log('✅ [TTS] Cloud TTS loaded and started successfully');
            } catch (error) {
              console.error('❌ [TTS] Failed to start playback:', error);
              // Still show player even if playback fails
              setShowTTSPlayer(true);
            }
          }, 200); // Short delay after duration detection
        } else {
          // Show player anyway but warn about potential issues
          setShowTTSPlayer(true);
          console.log('⚠️ [TTS] Cloud TTS loaded (duration unknown)');
        }

        // Clean up temp file after some time (keep it for a while in case TrackPlayer needs it)
        setTimeout(async () => {
          try {
            const cleanupFile = new File(tempFileUrl);
            await cleanupFile.delete();
            console.log('🧹 [TTS] Cleaned up temp file');
          } catch (error) {
            console.warn('⚠️ [TTS] Failed to clean up temp file:', error);
          }
        }, 30000); // Clean up after 30 seconds
      } else {
        // Local TTS - export to audio file using react-native-tts-export
        console.log('🎵 [TTS] Using local TTS with file export');

        try {
          // Get TTS settings
          const settings = ttsSettings.getSettings();

          // Generate filename
          const filename = `local_tts_${Date.now()}`;

          // Get selected voice ID
          const iosVoiceId = ttsSettings.getIOSVoiceId(settings.voice);
          console.log('🎵 [TTS] Using voice:', settings.voice, 'ID:', iosVoiceId);

          // Convert speed (0.5-2.0) to iOS rate (0.1-0.95)
          // Linear interpolation: rate = 0.1 + ((speed - 0.5) / 1.5) * 0.85
          const normalizedSpeed = Math.max(0.5, Math.min(2.0, settings.speed));
          const iosRate = 0.1 + ((normalizedSpeed - 0.5) / 1.5) * 0.85;

          console.log('🎵 [TTS] Exporting TTS to audio file...');
          console.log('🎵 [TTS] Voice ID:', iosVoiceId, 'Rate:', iosRate.toFixed(2));

          // Export with voice and rate params passed directly
          const filepath = await Tts.export(textToSpeak, {
            filename: filename,
            overwrite: true,
            iosVoiceId: iosVoiceId,
            rate: iosRate,
          });

          console.log('🎵 [TTS] Local TTS file generated:', filepath);

          // Load the audio file into TrackPlayer
          await loadAudioIntoTrackPlayer(filepath, {
            title: 'Text-to-Speech',
            artist: 'Alma',
            album: 'Study Session',
          });

          // Wait for duration to be detected before starting playback
          let attempts = 0;
          const maxAttempts = 20; // 2 seconds max wait

          const waitForDuration = async (): Promise<boolean> => {
            while (attempts < maxAttempts) {
              try {
                const duration = await TrackPlayer.getDuration();
                if (duration && duration > 0) {
                  console.log('🎵 [TTS] Duration detected:', duration);
                  return true;
                }
              } catch (error) {
                console.warn('⚠️ [TTS] Error checking duration:', error);
              }

              attempts++;
              await new Promise(resolve => setTimeout(resolve, 100));
            }
            console.warn('⚠️ [TTS] Could not detect duration, proceeding anyway');
            return false;
          };

          const durationDetected = await waitForDuration();

          if (durationDetected) {
            // Auto-start playback after duration is detected
            setTimeout(async () => {
              try {
                await TrackPlayer.play();
                setShowTTSPlayer(true);
                console.log('✅ [TTS] Local TTS loaded and started successfully');
              } catch (error) {
                console.error('❌ [TTS] Failed to start playback:', error);
                // Still show player even if playback fails
                setShowTTSPlayer(true);
              }
            }, 200); // Short delay after duration detection
          } else {
            // Show player anyway but warn about potential issues
            setShowTTSPlayer(true);
            console.log('⚠️ [TTS] Local TTS loaded (duration unknown)');
          }

          // Clean up temp file after some time
          setTimeout(async () => {
            try {
              const cleanupFile = new File(filepath);
              await cleanupFile.delete();
              console.log('🧹 [TTS] Cleaned up local TTS temp file');
            } catch (error) {
              console.warn('⚠️ [TTS] Failed to clean up temp file:', error);
            }
          }, 30000); // Clean up after 30 seconds
        } catch (error) {
          console.error('❌ [TTS] Failed to export local TTS:', error);
          throw error; // Re-throw to be caught by outer catch
        }
      }
    } catch (error) {
      console.error('❌ [TTS] Failed to generate/load TTS:', error);
      // Show error to user
      Alert.alert(
        'TTS Error',
        'Failed to generate text-to-speech. Please try again.',
        [{ text: 'OK' }]
      );
    } finally {
      setIsGeneratingTTS(false);
    }
  }, [selectedNode, editableContent, content, ttsMode, source, navigation, loadAudioIntoTrackPlayer, storageService]);

  // Undo function
  const handleUndo = () => {
    if (historyIndex > 0) {
      const newIndex = historyIndex - 1;
      setHistoryIndex(newIndex);
      setEditableContent(history[newIndex]);
      setLastSavedContent(history[newIndex]);
    }
  };

  // Redo function
  const handleRedo = () => {
    if (historyIndex < history.length - 1) {
      const newIndex = historyIndex + 1;
      setHistoryIndex(newIndex);
      setEditableContent(history[newIndex]);
      setLastSavedContent(history[newIndex]);
    }
  };

  // Save to cloud (only this persists to cloud)
  const handleSave = async () => {
    if (!source) return;

    try {
      console.log('💾 [FOCUS] Save button pressed for source:', source.id);
      const userId = await storageService.getUserId();
      const sourcePath = `${userId}/sources/${source.id}.txt`;

      console.log(`📤 [FOCUS] Uploading ${editableContent.length} chars to fixed path:`, sourcePath);

      // Upload to fixed path with upsert
      const { error: uploadError } = await supabase.storage
        .from('alma-uploads')
        .upload(sourcePath, editableContent, {
          contentType: 'text/plain',
          upsert: true,
        });

      if (uploadError) {
        throw uploadError;
      }

      console.log('✅ [FOCUS] Source content saved to cloud successfully');
      setContent(editableContent);
      Keyboard.dismiss();
    } catch (error) {
      console.error('❌ [FOCUS] Failed to save source content:', error);
      Alert.alert('Save Failed', 'Unable to save changes. Please try again.');
    }
  };

  // Retry transcription for audio sources
  const handleRetryTranscription = async () => {
    if (isRetryingTranscription || !source || source.type !== 'audio') return;

    setIsRetryingTranscription(true);
    try {
      // Get the audio path
      const audioPath = await localStorageService.getAudioPath(source);
      if (!audioPath) {
        Alert.alert('Error', 'Audio file not found');
        setIsRetryingTranscription(false);
        return;
      }

      const transcriptionConfig = await transcriptionSettings.loadSettings();
      const storageConfig = await storageSettings.loadSettings();
      const isEphemeralSource = transcriptionConfig.mode === 'cloud' && storageConfig.mode === 'local';

      // Helper function to perform the actual transcription
      const performTranscription = async () => {
        const transcriptionName = source.title || 'Audio';
        startTranscription(transcriptionName);

        transcriptionManager.setProgressCallback((progressUpdate: TranscriptionProgress) => {
          updateProgress(progressUpdate);
        });

        try {
          const result = await transcriptionManager.transcribe(
            audioPath,
            source.id,
            { ephemeral: isEphemeralSource }
          );

          if (result.success && result.transcript) {
            const userId = await storageService.getUserId();

            // Upload transcript to cloud storage (only if not in local-only mode)
            await storageSettings.loadSettings();
            if (!storageSettings.isLocalOnly()) {
              const sourcePath = `${userId}/sources/${source.id}.txt`;

              const { error: uploadError } = await supabase.storage
                .from('alma-uploads')
                .upload(sourcePath, result.transcript, {
                  contentType: 'text/plain',
                  upsert: true,
                });

              if (uploadError) {
                throw uploadError;
              }

              console.log('✅ [TRANSCRIBE] Transcript saved to cloud');
            } else {
              console.log('⏭️ [TRANSCRIBE] Skipping cloud upload (local-only mode)');
            }

            // Store transcript to local storage for offline access
            try {
              console.log('💾 [TRANSCRIBE] Storing transcript to local storage...');
              const { contentId } = await localStorageService.storeTextContent(result.transcript, 'text/plain');
              console.log(`✅ [TRANSCRIBE] Transcript stored locally with ID: ${contentId.substring(0, 16)}...`);

              // Update source with content_id in database
              const { error: updateError } = await supabase
                .from('sources')
                .update({ content_id: contentId })
                .eq('id', source.id)
                .eq('user_id', userId);

              if (updateError) {
                console.warn('⚠️ [TRANSCRIBE] Failed to update source with content_id:', updateError);
              } else {
                console.log('✅ [TRANSCRIBE] Updated source with content_id in database');
                // Update local source object and persist to local metadata
                source.content_id = contentId;
                await localStorageService.saveSourceMetadata(source);
                console.log('✅ [TRANSCRIBE] Updated local source metadata with content_id');

                // Also try to reload the source from database to ensure we have the latest version
                try {
                  const { data: updatedSource, error: fetchError } = await supabase
                    .from('sources')
                    .select('*')
                    .eq('id', source.id)
                    .eq('user_id', userId)
                    .single();

                  if (!fetchError && updatedSource) {
                    // Update the route params with the fresh source data
                    Object.assign(source, updatedSource);
                    console.log('✅ [TRANSCRIBE] Reloaded source from database with latest content_id');
                  }
                } catch (reloadError) {
                  console.warn('⚠️ [TRANSCRIBE] Failed to reload source from database:', reloadError);
                }
              }
            } catch (storageError) {
              console.warn('⚠️ [TRANSCRIBE] Failed to store transcript locally:', storageError);
              // Continue anyway, we still have cloud copy
            }

            // Update local content
            setContent(result.transcript);
            setEditableContent(result.transcript);
            setHistory([result.transcript]);
            setHistoryIndex(0);
            setLastSavedContent(result.transcript);
            setHasTranscript(true); // Mark as having transcript

            if (transcriptionConfig.mode !== 'local') {
              completeTranscription();
            }
            Alert.alert('Success', 'Transcription completed successfully');
          } else {
            updateProgress({
              progress: 0,
              status: 'failed',
              message: result.error || 'Transcription failed',
            });
            completeTranscription();
            Alert.alert('Error', result.error || 'Transcription failed');
          }
        } catch (transcriptionError) {
          console.error('Transcription failed:', transcriptionError);
          updateProgress({
            progress: 0,
            status: 'failed',
            message: 'Transcription failed',
          });
          completeTranscription();
          throw transcriptionError;
        } finally {
          transcriptionManager.clearProgressCallback();
        }
      };

      // Get transcription settings to determine mode
      // Check which transcription mode is being used
      if (transcriptionConfig.mode === 'local') {
        // Local mode: estimate duration from file size if available
        // Rough estimate: 1MB ~ 5 minutes for typical recordings
        const estimatedDuration = source.audio_size ? (source.audio_size / 1024 / 1024) * 5 * 60 : 0;

        await showLongTranscriptionWarning({
          durationSeconds: estimatedDuration,
          onConfirm: async () => {
            await performTranscription();
          },
          onCancel: () => {
            // User cancelled transcription
            console.log('User cancelled retry transcription');
          },
          showAlert: (callbacks) => {
            // Show AlmaAlert instead of native alert
            setTranscriptionWarningCallbacks(callbacks);
            setShowTranscriptionWarningAlert(true);
          }
        });
      } else {
        // Cloud mode: always check upload policy since audio gets uploaded to server for transcription
        const audioFile = new File(audioPath);
        if (audioFile.size) {
          const action = await getUploadAction(audioFile.size);

          if (action === 'wait-for-wifi') {
            console.log('📡 User policy is WiFi-only, waiting for WiFi');
            updateProgress({
              progress: 0,
              status: 'paused',
              message: 'Waiting for WiFi connection to transcribe',
            });
            completeTranscription();
            setShowWiFiRequiredAlert(true);
            return;
          } else if (action === 'show-prompt') {
            console.log('📡 Showing upload policy prompt');
            updateProgress({
              progress: 0,
              status: 'paused',
              message: 'Waiting for user decision',
            });

            showUploadPolicyPrompt(audioFile.size, async (policy) => {
              await saveUploadPolicy(policy);

              if (policy === 'wifi-only') {
                completeTranscription();
                setShowWiFiRequiredAlert(true);
              } else {
                // Proceed with transcription
                await performTranscription();
              }
            });
            return;
          }
        }

        // No upload policy issue, proceed with transcription
        await performTranscription();
      }
    } catch (error) {
      console.error('Retry transcription error:', error);
      completeTranscription();
      Alert.alert('Error', 'Failed to retry transcription');
    } finally {
      setIsRetryingTranscription(false);
    }
  };

  const contentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: fadeAnimation.value,
  }));

  // Ask modal height animated style
  const askModalAnimatedStyle = useAnimatedStyle(() => ({
    height: askModalHeightShared.value,
  }));

  // FAB animated styles
  const fabAnimatedStyle = useAnimatedStyle(() => ({
    opacity: fabOpacity.value,
    transform: [{ scale: fabScale.value }],
  }));

  // Button position animation based on audio collapse/expand
  const buttonPositionAnimatedStyle = useAnimatedStyle(() => ({
    bottom: insets.bottom + (hasBottomPlayer ? buttonBottomOffset.value : 80),
  }));

  // Individual pill animated styles for stagger effect
  const pill1AnimatedStyle = useAnimatedStyle(() => ({
    opacity: pill1Opacity.value,
    transform: [
      { translateX: pill1TranslateX.value },
      { translateY: pill1TranslateY.value },
      { scale: pill1Scale.value },
    ],
  }));

  const pill2AnimatedStyle = useAnimatedStyle(() => ({
    opacity: pill2Opacity.value,
    transform: [
      { translateX: pill2TranslateX.value },
      { translateY: pill2TranslateY.value },
      { scale: pill2Scale.value },
    ],
  }));

  const pill3AnimatedStyle = useAnimatedStyle(() => ({
    opacity: pill3Opacity.value,
    transform: [
      { translateX: pill3TranslateX.value },
      { translateY: pill3TranslateY.value },
      { scale: pill3Scale.value },
    ],
  }));

  const pill4AnimatedStyle = useAnimatedStyle(() => ({
    opacity: pill4Opacity.value,
    transform: [
      { translateX: pill4TranslateX.value },
      { translateY: pill4TranslateY.value },
      { scale: pill4Scale.value },
    ],
  }));

  const expandedFabAnimatedStyle = useAnimatedStyle(() => ({
    opacity: fabExpansion.value,
    transform: [
      { translateY: (1 - fabExpansion.value) * 12 },
      { scale: 0.9 + fabExpansion.value * 0.1 },
    ],
  }));

  const collapsedFabAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { scale: 0.95 + (1 - fabExpansion.value) * 0.05 },
    ],
  }));

  const editFabButtonStyle = useAnimatedStyle(() => ({
    opacity: fabExpansion.value,
  }));
  const speedFabButtonStyle = useAnimatedStyle(() => ({
    opacity: fabExpansion.value,
  }));
  const listenFabButtonStyle = useAnimatedStyle(() => ({
    opacity: fabExpansion.value,
  }));
  const askFabButtonStyle = useAnimatedStyle(() => ({
    opacity: fabExpansion.value,
  }));

  // Handle scroll to show/hide FAB and update progress
  const handleScroll = (event: any) => {
    'worklet';
    const offsetY = event.nativeEvent.contentOffset.y;
    const contentHeight = event.nativeEvent.contentSize.height;
    const scrollViewHeight = event.nativeEvent.layoutMeasurement.height;

    scrollY.value = offsetY;

    // Calculate scroll progress (0 to 1) and update shared value directly
    const maxScroll = contentHeight - scrollViewHeight;
    const progress = maxScroll > 0 ? Math.min(offsetY / maxScroll, 1) : 0;
    scrollProgress.value = progress;

    // Animate individual pills with stagger effect as they get sucked into FAB
    const staggerDelay = 50; // delay between each pill
    const shouldShowFab = offsetY > 200;

    // Update FAB visibility state for CreateNoteButton positioning
    if (shouldShowFab !== isFabVisible) {
      setIsFabVisible(shouldShowFab);
    }

    if (shouldShowFab) {
      // Pills get sucked into FAB position (bottom right) - staggered
      // Pill 1
      pill1Opacity.value = withTiming(0, { duration: 280, easing: Easing.in(Easing.cubic) });
      pill1Scale.value = withTiming(0.3, { duration: 280, easing: Easing.in(Easing.cubic) });
      pill1TranslateX.value = withTiming(50, { duration: 280, easing: Easing.in(Easing.cubic) });
      pill1TranslateY.value = withTiming(-20, { duration: 280, easing: Easing.in(Easing.cubic) });

      // Pill 2 (delayed)
      pill2Opacity.value = withTiming(0, { duration: 280, delay: staggerDelay, easing: Easing.in(Easing.cubic) });
      pill2Scale.value = withTiming(0.3, { duration: 280, delay: staggerDelay, easing: Easing.in(Easing.cubic) });
      pill2TranslateX.value = withTiming(50, { duration: 280, delay: staggerDelay, easing: Easing.in(Easing.cubic) });
      pill2TranslateY.value = withTiming(-20, { duration: 280, delay: staggerDelay, easing: Easing.in(Easing.cubic) });

      // Pill 3 (delayed more)
      pill3Opacity.value = withTiming(0, { duration: 280, delay: staggerDelay * 2, easing: Easing.in(Easing.cubic) });
      pill3Scale.value = withTiming(0.3, { duration: 280, delay: staggerDelay * 2, easing: Easing.in(Easing.cubic) });
      pill3TranslateX.value = withTiming(50, { duration: 280, delay: staggerDelay * 2, easing: Easing.in(Easing.cubic) });
      pill3TranslateY.value = withTiming(-20, { duration: 280, delay: staggerDelay * 2, easing: Easing.in(Easing.cubic) });

      // Pill 4 (delayed most)
      pill4Opacity.value = withTiming(0, { duration: 280, delay: staggerDelay * 3, easing: Easing.in(Easing.cubic) });
      pill4Scale.value = withTiming(0.3, { duration: 280, delay: staggerDelay * 3, easing: Easing.in(Easing.cubic) });
      pill4TranslateX.value = withTiming(50, { duration: 280, delay: staggerDelay * 3, easing: Easing.in(Easing.cubic) });
      pill4TranslateY.value = withTiming(-20, { duration: 280, delay: staggerDelay * 3, easing: Easing.in(Easing.cubic) });

      fabOpacity.value = withTiming(1, { duration: 250, easing: Easing.out(Easing.ease) });
      fabScale.value = withTiming(1, { duration: 250, easing: Easing.out(Easing.ease) });
    } else {
      // Pills expand back from FAB position - reverse stagger
      // Pill 1
      pill1Opacity.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
      pill1Scale.value = withTiming(1, { duration: 280, easing: Easing.out(Easing.cubic) });
      pill1TranslateX.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) });
      pill1TranslateY.value = withTiming(0, { duration: 280, easing: Easing.out(Easing.cubic) });

      // Pill 2 (delayed)
      pill2Opacity.value = withTiming(1, { duration: 280, delay: staggerDelay, easing: Easing.out(Easing.cubic) });
      pill2Scale.value = withTiming(1, { duration: 280, delay: staggerDelay, easing: Easing.out(Easing.cubic) });
      pill2TranslateX.value = withTiming(0, { duration: 280, delay: staggerDelay, easing: Easing.out(Easing.cubic) });
      pill2TranslateY.value = withTiming(0, { duration: 280, delay: staggerDelay, easing: Easing.out(Easing.cubic) });

      // Pill 3 (delayed more)
      pill3Opacity.value = withTiming(1, { duration: 280, delay: staggerDelay * 2, easing: Easing.out(Easing.cubic) });
      pill3Scale.value = withTiming(1, { duration: 280, delay: staggerDelay * 2, easing: Easing.out(Easing.cubic) });
      pill3TranslateX.value = withTiming(0, { duration: 280, delay: staggerDelay * 2, easing: Easing.out(Easing.cubic) });
      pill3TranslateY.value = withTiming(0, { duration: 280, delay: staggerDelay * 2, easing: Easing.out(Easing.cubic) });

      // Pill 4 (delayed most)
      pill4Opacity.value = withTiming(1, { duration: 280, delay: staggerDelay * 3, easing: Easing.out(Easing.cubic) });
      pill4Scale.value = withTiming(1, { duration: 280, delay: staggerDelay * 3, easing: Easing.out(Easing.cubic) });
      pill4TranslateX.value = withTiming(0, { duration: 280, delay: staggerDelay * 3, easing: Easing.out(Easing.cubic) });
      pill4TranslateY.value = withTiming(0, { duration: 280, delay: staggerDelay * 3, easing: Easing.out(Easing.cubic) });

      fabOpacity.value = withTiming(0, { duration: 200 });
      fabScale.value = withTiming(0.8, { duration: 200 });
    }
  };

  useEffect(() => {
    fabExpansion.value = withTiming(fabExpanded ? 1 : 0, {
      duration: fabExpanded ? 240 : 180,
      easing: fabExpanded ? Easing.out(Easing.cubic) : Easing.in(Easing.cubic),
    });
  }, [fabExpanded, fabExpansion]);

  // Memoized button handlers to prevent re-renders
  const handleAskPress = useCallback(() => {
    setShowAskView(true);
    setIsAskViewOpen(true);
    askModalHeightShared.value = 450; // Reset to medium height
  }, []);

  const handleDragStart = useCallback((e: any) => {
    dragStartYShared.value = e.nativeEvent.pageY;
    dragStartHeightShared.value = askModalHeightShared.value;
  }, []);

  const handleDragMove = useCallback((e: any) => {
    const currentY = e.nativeEvent.pageY;
    const deltaY = dragStartYShared.value - currentY; // Dragging up = positive
    const maxHeight = Dimensions.get('window').height - 100;
    const newHeight = Math.max(Math.min(dragStartHeightShared.value + deltaY, maxHeight), 450);
    askModalHeightShared.value = newHeight;
  }, []);

  const handleDragEnd = useCallback(() => {
    // Determine snap target - only 2 options: medium or full
    const screenHeight = Dimensions.get('window').height - 100;
    const midPoint = (450 + screenHeight) / 2;
    const targetHeight = askModalHeightShared.value > midPoint ? screenHeight : 450;

    // Smooth spring animation to target height
    askModalHeightShared.value = withSpring(
      targetHeight,
      {
        damping: 12,
        mass: 1,
        overshootClamping: true,
        restSpeedThreshold: 1,
        restDisplacementThreshold: 1,
      }
    );
  }, []);

  const handleReadPress = useCallback(() => {
    setShowRSVP(true);
  }, []);

  const handleEditPress = useCallback(() => {
    if (!isEditMode) {
      setIsEditMode(true);
      setTimeout(() => {
        textInputRef.current?.focus();
      }, 100);
    }
  }, [isEditMode]);

  // FAB-specific handlers (close FAB after action)
  const handleAskPressFab = useCallback(() => {
    setShowAskView(true);
    setIsAskViewOpen(true);
    setFabExpanded(false);
  }, []);

  const handleListenPressFab = useCallback(() => {
    handleListenPress();
    setFabExpanded(false);
  }, [handleListenPress]);

  const handleReadPressFab = useCallback(() => {
    setShowRSVP(true);
    setFabExpanded(false);
  }, []);

  const handleEditPressFab = useCallback(() => {
    if (!isEditMode) {
      setIsEditMode(true);
      setFabExpanded(false);
      setTimeout(() => {
        textInputRef.current?.focus();
      }, 100);
    }
  }, [isEditMode]);

  // Memoize disabled states to prevent unnecessary re-renders
  const isAudioSource = source?.type === 'audio';
  const isURLSource = source?.type === 'url';
  const isYouTubeSource = source?.type === 'url' && !!source?.video_identifier;
  const isTranscriptSource = isAudioSource || isURLSource || isYouTubeSource;
  const hasEditableContent = editableContent.trim().length > 0;

  const askDisabled = useMemo(() =>
    isAudioSource && !hasEditableContent,
    [isAudioSource, hasEditableContent]
  );

  const readDisabled = useMemo(() =>
    isAudioSource && !hasEditableContent,
    [isAudioSource, hasEditableContent]
  );

  const editDisabled = useMemo(() =>
    isEditMode || (isAudioSource && !hasEditableContent),
    [isEditMode, isAudioSource, hasEditableContent]
  );

  // Memoize button labels and icons to prevent re-renders
  const listenLabel = useMemo(() =>
    isGeneratingTTS ? 'Loading…' : 'Listen',
    [isGeneratingTTS]
  );

  const listenIcon = useMemo(() =>
    isGeneratingTTS ? 'hourglass' : 'play',
    [isGeneratingTTS]
  ) as IoniconName;

  const editLabel = useMemo(() =>
    isEditMode ? "Done" : "Edit",
    [isEditMode]
  );

  const editIcon = useMemo(() =>
    isEditMode ? "checkmark" : "create-outline",
    [isEditMode]
  ) as IoniconName;

  // Calculate CreateNoteButton position (above action pills when visible, lower when FAB is visible)
  const createNoteButtonBottom = useMemo(() => {
    if (isFabVisible) {
      // When FAB is visible (pills hidden), position at lower default position
      return insets.bottom + (hasBottomPlayer ? 160 : 104);
    } else {
      // When pills are visible, position above them
      const actionPillsBottom = insets.bottom + (hasBottomPlayer ? 160 : 104);
      return actionPillsBottom + 60; // 60px above the action pills
    }
  }, [isFabVisible, insets.bottom, hasBottomPlayer]);

  interface FocusActionButtonProps {
    label: string;
    hint?: string;
    iconName: IoniconName;
    onPress: () => void;
    disabled?: boolean;
  }

  const FocusActionButton: React.FC<FocusActionButtonProps> = ({ label, hint, iconName, onPress, disabled }) => (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        styles.focusActionPressable,
        pressed && !disabled && styles.focusActionPressablePressed,
        disabled && styles.focusActionPressableDisabled,
      ]}
      hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
    >
      <View style={styles.focusActionContainer}>
        <View style={[styles.focusActionShadow, disabled && styles.focusActionShadowDisabled]} />
        <LinearGradient
          pointerEvents="none"
          colors={[
            'rgba(255, 255, 255, 0.16)',
            'rgba(120, 200, 255, 0.08)',
            'rgba(30, 60, 90, 0.14)',
          ]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.focusActionGradient, disabled && styles.focusActionGradientDisabled]}
        >
          <LinearGradient
            pointerEvents="none"
            colors={[
              'rgba(255, 255, 255, 0.18)',
              'rgba(255, 255, 255, 0.04)',
              'rgba(0, 0, 0, 0)',
            ]}
            start={{ x: 0.1, y: 0 }}
            end={{ x: 0.9, y: 1 }}
            style={styles.focusActionSheen}
          />
          <View style={[styles.focusActionInner, disabled && styles.focusActionInnerDisabled]}>
            <Ionicons
              name={iconName}
              size={18}
              color={disabled ? 'rgba(255, 255, 255, 0.4)' : '#FFFFFF'}
            />
            <View style={styles.focusActionTextGroup}>
              {hint ? (
                <Text
                  style={[styles.focusActionHint, disabled && styles.focusActionHintDisabled]}
                  numberOfLines={1}
                >
                  {hint}
                </Text>
              ) : null}
              <Text
                style={[styles.focusActionLabel, disabled && styles.focusActionLabelDisabled]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.92}
              >
                {label}
              </Text>
            </View>
          </View>
        </LinearGradient>
      </View>
    </Pressable>
  );

  const renderContent = () => {
    switch (viewMode) {
      case 'reader':
        return (
          <Animated.View style={[{ flex: 1 }, contentAnimatedStyle]}>
            <ScrollView
              ref={readerScrollRef}
              key={`reader-scroll-${readerRenderKey}`}
              style={styles.content}
              contentContainerStyle={{
                padding: 20,
                // Add extra bottom space depending on player visibility
                paddingBottom: isKeyboardVisible
                  ? keyboardHeight + 10
                  : playerAvailable
                    ? miniPlayerHidden
                      ? 220
                      : 320
                    : 20,
              }}
              onScroll={handleScroll}
              scrollEventThrottle={16}
            >
              {/* Document Preview Button for sources with document_content_id */}
              {documentUri && source?.document_content_id && (
                <TouchableOpacity
                  style={styles.documentPreviewButton}
                  onPress={handleOpenDocument}
                  activeOpacity={0.7}
                >
                  <View style={styles.documentPreviewContent}>
                    <View style={styles.documentHeaderRow}>
                      <View style={[
                        styles.documentTypeBadge,
                        {
                          backgroundColor: source.document_mime_type?.includes('pdf') ? 'rgba(255, 107, 107, 0.15)' :
                            source.document_mime_type?.includes('word') ? 'rgba(74, 144, 226, 0.15)' :
                              source.document_mime_type?.includes('presentation') ? 'rgba(255, 159, 64, 0.15)' :
                                'rgba(152, 221, 228, 0.15)'
                        }
                      ]}>
                        <Text style={[
                          styles.documentTypeBadgeText,
                          {
                            color: source.document_mime_type?.includes('pdf') ? '#FF6B6B' :
                              source.document_mime_type?.includes('word') ? '#4A90E2' :
                                source.document_mime_type?.includes('presentation') ? '#FF9F40' :
                                  '#98DDE4'
                          }
                        ]}>
                          {source.document_mime_type?.includes('pdf') ? 'PDF' :
                            source.document_mime_type?.includes('word') ? 'DOCX' :
                              source.document_mime_type?.includes('presentation') ? 'PPTX' :
                                'TXT'}
                        </Text>
                      </View>
                      <Ionicons name="open-outline" size={20} color="rgba(255, 255, 255, 0.5)" />
                    </View>
                    <Text style={styles.documentPreviewTitle} numberOfLines={2}>
                      {documentFilename || 'Document'}
                    </Text>
                    <Text style={styles.documentPreviewSubtitle}>
                      Tap to view original file
                    </Text>
                  </View>
                </TouchableOpacity>
              )}

              {/* URL Preview Box for non-YouTube URL sources */}
              {source?.type === 'url' && !source.video_identifier && (
                <TouchableOpacity
                  style={styles.urlPreviewButton}
                  onPress={() => {
                    if (source.original_url) {
                      Linking.openURL(source.original_url).catch(err => {
                        console.error('Failed to open URL:', err);
                        Alert.alert('Error', 'Could not open URL');
                      });
                    }
                  }}
                  activeOpacity={0.7}
                >
                  <View style={styles.urlPreviewContent}>
                    <View style={styles.urlHeaderRow}>
                      {source.favicon_url ? (
                        <Image
                          source={{ uri: source.favicon_url }}
                          style={styles.faviconImage}
                        />
                      ) : (
                        <View style={styles.faviconPlaceholder}>
                          <Ionicons name="globe" size={16} color="#98DDE4" />
                        </View>
                      )}
                      <Ionicons name="open-outline" size={20} color="rgba(255, 255, 255, 0.5)" />
                    </View>
                    <Text style={styles.urlPreviewTitle} numberOfLines={2}>
                      {source.webpage_title || source.title || 'Webpage'}
                    </Text>
                    <Text style={styles.urlPreviewUrl} numberOfLines={1}>
                      {source.original_url ? new URL(source.original_url).hostname : 'Unknown'}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}

              {/* YouTube Video Embed for URL sources with video_identifier */}
              {source?.type === 'url' && source.video_identifier && (
                <View style={styles.youtubeWrapper}>
                  <View style={styles.youtubeContainer}>
                    <YoutubePlayer
                      videoId={source.video_identifier}
                      height={250}
                      width={Dimensions.get('window').width - 32}
                      play={false}
                      allowWebViewZoom={false}
                      forceAndroidAutoplay={false}
                      webViewProps={{
                        androidLayerType: 'hardware',
                        allowsInlineMediaPlayback: true,
                        mediaPlaybackRequiresUserAction: false,
                      }}
                      initialPlayerParams={{
                        controls: true,
                        modestbranding: true,
                        rel: false,
                        preventFullScreen: false,
                      }}
                      onError={(error) => {
                        console.warn('YouTube Player Error:', error);
                        Alert.alert('Video Error', 'Failed to load YouTube video');
                      }}
                      onReady={() => console.log('YouTube Player Ready')}
                    />
                  </View>
                  <TouchableOpacity
                    style={styles.openYoutubeButton}
                    onPress={() => {
                      const youtubeUrl = `https://www.youtube.com/watch?v=${source.video_identifier}`;
                      Linking.openURL(youtubeUrl).catch(err => {
                        console.error('Failed to open YouTube URL:', err);
                        Alert.alert('Error', 'Could not open YouTube app');
                      });
                    }}
                  >
                    <Ionicons name="logo-youtube" size={20} color="#FF0000" />
                    <Text style={styles.openYoutubeText}>Open in YouTube</Text>
                  </TouchableOpacity>
                </View>
              )}

              {/* Photo Gallery for photo sources - Stacked Cards Hero */}
              {source?.type === 'photo' && photoPaths.length > 0 && (
                <View style={styles.photoGalleryContainer}>
                  <TouchableOpacity
                    style={styles.stackedCardsWrapper}
                    onPress={() => {
                      setSelectedPhotoIndex(0);
                      setShowFullScreenPhoto(true);
                    }}
                    activeOpacity={0.95}
                  >
                    {/* Title and count overlay on top */}
                    <View style={styles.photoHeaderOverlay}>
                      <Text style={styles.photoGalleryTitle}>Photos</Text>
                      <View style={styles.photoCountBadge}>
                        <Ionicons name="images" size={18} color="#98DDE4" />
                        <Text style={styles.photoCountText}>{photoPaths.length}</Text>
                      </View>
                    </View>

                    <View style={styles.stackedCardsContainer}>
                      {/* Stack of cards - show up to 3 cards stacked */}
                      {photoPaths.slice(0, Math.min(3, photoPaths.length)).reverse().map((photoPath, index) => {
                        const actualIndex = Math.min(2, photoPaths.length - 1) - index;
                        const offset = actualIndex * 16;
                        const scale = 1 - (actualIndex * 0.06);
                        const rotation = actualIndex * 5; // Add rotation for tilt effect

                        return (
                          <View
                            key={index}
                            style={[
                              styles.stackedCard,
                              {
                                top: offset,
                                transform: [
                                  { scale },
                                  { rotate: `${rotation}deg` }
                                ],
                                zIndex: -actualIndex,
                              }
                            ]}
                          >
                            <Image
                              source={{ uri: photoPaths[photoPaths.length - 1 - index] }}
                              style={styles.stackedCardImage}
                              resizeMode="cover"
                            />
                            {/* Subtle gradient overlay for depth */}
                            <LinearGradient
                              colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.15)']}
                              style={styles.cardGradient}
                              pointerEvents="none"
                            />
                          </View>
                        );
                      })}
                    </View>

                    {/* Tap to view hint */}
                    <View style={styles.tapToViewHint}>
                      <Ionicons name="expand-outline" size={16} color="rgba(255,255,255,0.6)" />
                      <Text style={styles.tapToViewText}>Tap to view</Text>
                    </View>
                  </TouchableOpacity>
                </View>
              )}

              {/* MiniPlayer is rendered docked at bottom; keep space via paddingBottom above */}

              {loading ? (
                <View style={styles.loadingContainer}>
                  <AlmaSpinner size={40} color="#98DDE4" />
                  <Text style={styles.loadingText}>Loading content...</Text>
                </View>
              ) : (
                <View style={{ flex: 1 }}>
                  {/* Transcribe button for audio sources - hide after transcription */}
                  {source?.type === 'audio' && !editableContent.trim() && (
                    <View style={styles.transcribeContainer}>
                      <LinearGradient
                        colors={['rgba(152, 221, 228, 0.3)', 'rgba(152, 221, 228, 0.15)', 'rgba(152, 221, 228, 0.2)']}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.transcribeButtonBorder}
                      >
                        <TouchableOpacity
                          style={styles.transcribeButton}
                          onPress={handleRetryTranscription}
                          disabled={isRetryingTranscription}
                        >
                          <Ionicons
                            name={isRetryingTranscription ? 'hourglass' : 'document-text'}
                            size={20}
                            color="#FFFFFF"
                          />
                          <Text style={styles.transcribeButtonText}>
                            {isRetryingTranscription ? 'Transcribing...' : 'Transcribe'}
                          </Text>
                          <View style={styles.buttonFogOverlay} pointerEvents="none" />
                        </TouchableOpacity>
                      </LinearGradient>
                      <Text style={styles.transcribeHint}>
                        {transcriptionMode === 'cloud'
                          ? 'Convert audio to text using cloud processing • Faster and more accurate'
                          : 'Convert audio to text locally on your device'}
                      </Text>
                    </View>
                  )}

                  {/* Hide text content for photo sources - photos are displayed in the photo gallery */}
                  {source?.type !== 'photo' && (
                    <>
                      {/* Show helpful empty state for audio sources without transcript */}
                      {source?.type === 'audio' && !editableContent.trim() ? (
                        <View style={styles.audioEmptyState}>
                          <Ionicons name="musical-notes" size={48} color="rgba(152, 221, 228, 0.3)" />
                          <Text style={styles.audioEmptyTitle}>No transcript yet</Text>
                          <Text style={styles.audioEmptyHint}>
                            Tap the "Transcribe" button above to convert your audio to text
                          </Text>
                        </View>
                      ) : isEditMode ? (
                        <TextInput
                          ref={textInputRef}
                          style={[
                            styles.editableText,
                            isKeyboardVisible && { marginBottom: keyboardHeight + 20 }
                          ]}
                          value={editableContent}
                          onChangeText={handleContentChange}
                          multiline
                          placeholder={source?.type === 'audio' ? 'Transcript will appear here...' : 'Enter your text here...'}
                          placeholderTextColor="#666"
                          autoFocus={true}
                          keyboardType="default"
                          returnKeyType="default"
                        />
                      ) : (
                        <View style={styles.textContainer}>
                          {/* Transcript indicator for audio sources */}
                          {source?.type === 'audio' && editableContent.trim() && (
                            <View style={styles.transcriptIndicator}>
                              <View style={styles.transcriptBadge}>
                                <Ionicons name="mic" size={16} color="#FFFFFF" />
                              </View>
                              <View style={styles.transcriptTextContainer}>
                                <Text style={styles.transcriptLabel}>AUDIO TRANSCRIPT</Text>
                                <Text style={styles.transcriptSubtitle}>Transcribed from audio • Read-only</Text>
                              </View>
                            </View>
                          )}

                          {/* Transcript indicator for YouTube sources */}
                          {source?.type === 'url' && source.video_identifier && editableContent.trim() && (
                            <View style={styles.transcriptIndicator}>
                              <TouchableOpacity
                                style={styles.transcriptBadge}
                                onPress={() => {
                                  const youtubeUrl = `https://www.youtube.com/watch?v=${source.video_identifier}`;
                                  Linking.openURL(youtubeUrl).catch(err => {
                                    console.error('Failed to open YouTube URL:', err);
                                    Alert.alert('Error', 'Could not open YouTube');
                                  });
                                }}
                              >
                                <Ionicons name="logo-youtube" size={16} color="#FF0000" />
                              </TouchableOpacity>
                              <View style={styles.transcriptTextContainer}>
                                <Text style={styles.transcriptLabel}>YOUTUBE TRANSCRIPT</Text>
                                <Text style={styles.transcriptSubtitle}>Transcribed from video • Tap icon to open</Text>
                              </View>
                            </View>
                          )}

                          {/* Transcript indicator for URL sources (non-YouTube) */}
                          {source?.type === 'url' && !source.video_identifier && editableContent.trim() && (
                            <View style={styles.transcriptIndicator}>
                              <View style={styles.transcriptBadge}>
                                <Ionicons name="globe-outline" size={16} color="#FFFFFF" />
                              </View>
                              <View style={styles.transcriptTextContainer}>
                                <Text style={styles.transcriptLabel}>WEB CONTENT</Text>
                                <Text style={styles.transcriptSubtitle}>Extracted from webpage • Read-only</Text>
                              </View>
                            </View>
                          )}
                          <View style={styles.textLayerWrapper} ref={textLayerWrapperRef} onLayout={(e) => setTextWrapperOffsetY(e.nativeEvent.layout.y)}>

                            {/* Hidden measurement text to compute line breaks/positions */}
                            <Text
                              style={styles.measurementText}
                              onTextLayout={handleMeasuredTextLayout}
                            >
                              {editableContent}
                            </Text>

                            {/* Selectable text input for native selection (under overlays) */}
                            <TextInput
                              ref={textInputRef}
                              style={styles.editableText}
                              value={editableContent}
                              multiline
                              editable={false}
                              scrollEnabled={false}
                              placeholder={source?.type === 'audio' ? 'Transcript will appear here...' : 'Enter your text here...'}
                              placeholderTextColor="#666"
                              onSelectionChange={handleTextSelection}
                            />

                            {/* Highlight overlays (tappable, only over highlighted spans) */}
                            {!selectionMode && (
                              <View style={styles.highlightOverlayContainer} pointerEvents="box-none">
                                {annotations.flatMap((ann) => (
                                  lineLayouts
                                    .filter((ln) => Math.max(ln.start, ann.startPosition) < Math.min(ln.end, ann.endPosition))
                                    .map((ln, idx) => {
                                      const lineLen = Math.max(ln.end - ln.start, 1);
                                      const segStart = Math.max(ann.startPosition, ln.start);
                                      const segEnd = Math.min(ann.endPosition, ln.end);
                                      const before = segStart - ln.start;
                                      const segLen = Math.max(segEnd - segStart, 0);
                                      const baseX = ln.x || 0;
                                      const baseW = ln.width || 0;
                                      const left = baseX + baseW * (before / lineLen);
                                      const width = baseW * (segLen / lineLen);
                                      return (
                                        <Pressable
                                          key={`${ann.annotationId}-${idx}-${ln.start}`}
                                          onPress={() => handleAnnotationPress(ann)}
                                          onLongPress={() => enterSelectionMode()}
                                          delayLongPress={220}
                                          style={[
                                            styles.highlightLineOverlay,
                                            activeAnnotationId === ann.annotationId && styles.activeHighlightLineOverlay,
                                            { top: ln.y, height: ln.height, left, width },
                                          ]}
                                        />
                                      );
                                    })
                                ))}
                              </View>
                            )}
                          </View>
                        </View>
                      )}

                      {/* Show AudioPlayer for local TTS */}
                      {showAudioPlayer && source?.type !== 'audio' && (
                        <AudioPlayer
                          audioUrl={audioUri}
                          text={!audioUri ? (selectedNode ? selectedNode.text : editableContent) : undefined}
                          isAudioSource={false}
                          onClose={() => setShowAudioPlayer(false)}
                        />
                      )}
                    </>
                  )}
                </View>
              )}
            </ScrollView>
            <CreateNoteButton
              visible={viewMode === 'reader' && !isEditMode && showNoteButton}
              onPress={handleNoteButtonPress}
              bottom={createNoteButtonBottom}
            />
          </Animated.View>
        );

      case 'study':
        return (
          <Animated.View style={[styles.content, contentAnimatedStyle]}>
            <DocumentEditor
              ref={docEditorRef}
              source={source!}
              sourceContent={content}
              onDocumentChange={handleDocumentChange}
              onCreateAnnotation={handleAnnotationCreatedInEditor}
              onJumpToHighlight={handleJumpToHighlight}
              isStudyTabActive={true}
            />
          </Animated.View>
        );

      case 'practice':
        return (
          <Animated.View style={[styles.content, contentAnimatedStyle]}>
            <PracticeView
              source={source!}
              sourceContent={content}
            />
          </Animated.View>
        );

      default:
        return null;
    }
  };

  if (!source) {
    return (
      <SafeAreaView style={styles.container}>
        <FocusEmptyState onNavigateToLibrary={() => navigation.navigate('Library')} />
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      {/* Transcription Progress Banner */}
      <TranscriptionProgressComponent />

      {/* Success Banner */}
      {showSuccessBanner && (
        <Animated.View
          entering={FadeInDown.duration(220)}
          exiting={FadeOutUp.duration(160)}
          style={[styles.successBanner, { top: Math.max(insets.top + 12, 16) }]}
        >
          <View style={styles.successIconWrapper}>
            <Ionicons name="checkmark-circle" size={22} color="#00343C" />
          </View>
          <Text style={styles.successBannerText}>Added to your library</Text>
        </Animated.View>
      )}

      {/* Header with title */}
      <View style={styles.headerContainer}>
        <Text style={[styles.title, styles.titleInput]} numberOfLines={1}>
          {source.title}
        </Text>

        {/* Read Time and Progress Bar */}
        <View style={styles.headerInfoContainer}>
          {estimatedReadTime > 0 && (
            <View style={styles.readTimeContainer}>
              <Ionicons name="time-outline" size={14} color="#98DDE4" />
              <Text style={styles.readTimeText}>
                {estimatedReadTime} min read
              </Text>
            </View>
          )}

          {/* Scroll Progress Bar */}
          <View style={styles.progressBarContainer}>
            <View style={styles.progressBarBackground}>
              <Animated.View
                style={[
                  styles.progressBarFill,
                  progressBarAnimatedStyle
                ]}
              />
            </View>
          </View>
        </View>
      </View>

      {/* Content Area */}
      <View style={styles.contentContainer}>
        {renderContent()}
      </View>

      {showRSVP && (
        <RSVPReader
          text={selectedNode ? selectedNode.text : content}
          onClose={() => setShowRSVP(false)}
        />
      )}

      <Modal
        visible={showAskView}
        animationType="fade"
        transparent={true}
        onRequestClose={() => {
          setShowAskView(false);
          setIsAskViewOpen(false);
        }}
      >
        <BlurView intensity={20} tint="dark" style={styles.askModalBackdrop}>
          <Pressable
            style={styles.askModalBackdropTouchable}
            onPress={() => {
              setShowAskView(false);
              setIsAskViewOpen(false);
            }}
          />
          <KeyboardAvoidingView
            behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
            style={{ flex: 1, justifyContent: 'flex-end' }}
          >
            <Animated.View
              entering={FadeInDown.duration(300).delay(100)}
              exiting={FadeOutUp.duration(200)}
              style={[styles.askModalContent, askModalAnimatedStyle]}
            >
              <BlurView intensity={35} tint="dark" style={StyleSheet.absoluteFill} />
              <SafeAreaView style={styles.askModalInner} edges={['bottom']}>
                <Pressable
                  style={styles.askModalHeader}
                  onTouchStart={handleDragStart}
                  onTouchMove={handleDragMove}
                  onTouchEnd={handleDragEnd}
                >
                  <View style={styles.askModalHandle} />
                  <TouchableOpacity
                    onPress={() => {
                      setShowAskView(false);
                      setIsAskViewOpen(false);
                    }}
                    style={[styles.askModalCloseButton, styles.buttonCircleBackground]}
                  >
                    <Ionicons name="close" size={22} color="rgba(255, 255, 255, 0.5)" />
                  </TouchableOpacity>
                </Pressable>
                <AskView
                  source={source!}
                  selectedNode={selectedNode}
                  nodes={nodes}
                />
              </SafeAreaView>
            </Animated.View>
          </KeyboardAvoidingView>
        </BlurView>
      </Modal>

      {/* Backdrop to close expanded FAB */}
      {fabExpanded && viewMode === 'reader' && (
        <Pressable
          style={styles.fabBackdrop}
          onPress={() => setFabExpanded(false)}
        />
      )}

      {/* Keyboard Accessory - Undo/Redo/Done/Cancel (only in edit mode) */}
      {isKeyboardVisible && isEditMode && viewMode === 'reader' && !showAskView && (
        <View style={[styles.keyboardAccessory, { bottom: keyboardHeight }]}>
          <View style={styles.keyboardAccessoryInner}>
            <View style={styles.undoRedoContainer}>
              {/* Undo Button */}
              <TouchableOpacity
                style={[styles.undoRedoButton, historyIndex <= 0 && styles.undoRedoButtonDisabled]}
                onPress={handleUndo}
                disabled={historyIndex <= 0}
              >
                <Ionicons
                  name="chevron-back"
                  size={20}
                  color={historyIndex <= 0 ? 'rgba(255, 255, 255, 0.3)' : '#FFFFFF'}
                />
              </TouchableOpacity>

              {/* Redo Button */}
              <TouchableOpacity
                style={[styles.undoRedoButton, historyIndex >= history.length - 1 && styles.undoRedoButtonDisabled]}
                onPress={handleRedo}
                disabled={historyIndex >= history.length - 1}
              >
                <Ionicons
                  name="chevron-forward"
                  size={20}
                  color={historyIndex >= history.length - 1 ? 'rgba(255, 255, 255, 0.3)' : '#FFFFFF'}
                />
              </TouchableOpacity>
            </View>

            <View style={styles.editModeButtons}>
              {/* Cancel Button */}
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => {
                  setEditableContent(content);
                  setIsEditMode(false);
                  Keyboard.dismiss();
                }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>

              {/* Save Button */}
              <TouchableOpacity
                style={styles.doneButton}
                onPress={async () => {
                  await handleSave();
                  setIsEditMode(false);
                }}
              >
                <Text style={styles.doneButtonText}>Save</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* Fixed bottom action pills - morphs into FAB when scrolling */}
      {viewMode === 'reader' && !showAskView && (
        <Animated.View
          pointerEvents="box-none"
          style={[
            styles.glassActionPillContainer,
            buttonPositionAnimatedStyle,
          ]}
        >
          {/* Pill 1: Ask */}
          <Animated.View style={pill1AnimatedStyle} key="main-ask">
            <GlassActionPill
              label="Ask"
              iconName="chatbubbles-outline"
              onPress={handleAskPress}
              disabled={askDisabled}

            />
          </Animated.View>

          {/* Pill 2: Listen (conditional) */}
          {source?.type !== 'audio' && !(source?.type === 'url' && source?.video_identifier) && source?.type !== 'photo' && (
            <Animated.View style={pill2AnimatedStyle} key="main-listen">
              <GlassActionPill
                label={listenLabel}
                iconName={listenIcon}
                onPress={handleListenPress}
                disabled={isGeneratingTTS}

              />
            </Animated.View>
          )}

          {/* Pill 3: Read */}
          {source?.type !== 'photo' && (
            <Animated.View style={pill3AnimatedStyle} key="main-read">
              <GlassActionPill
                label="Read"
                iconName="flash"
                onPress={handleReadPress}
                disabled={readDisabled}

              />
            </Animated.View>
          )}

          {/* Pill 4: Edit - Hidden for audio, URL, and YouTube sources */}
          {!isTranscriptSource && source?.type !== 'photo' && (
            <Animated.View style={pill4AnimatedStyle} key="main-edit">
              <GlassActionPill
                label={editLabel}
                iconName={editIcon}
                onPress={handleEditPress}
                disabled={editDisabled}

              />
            </Animated.View>
          )}
        </Animated.View>
      )}

      {/* Expandable Controls FAB - show when buttons scroll out of view */}
      {viewMode === 'reader' && !showAskView && (
        <Animated.View
          style={[
            styles.controlsFab,
            {
              // Lift FAB when player is present to avoid overlap
              right: tabBarHorizontalInset,
            },
            buttonPositionAnimatedStyle,
            fabAnimatedStyle,
          ]}
        >
          <Animated.View
            pointerEvents={fabExpanded ? 'auto' : 'none'}
            style={[styles.expandedFabContainer, expandedFabAnimatedStyle]}
          >
            <Animated.View style={[styles.expandedButtonWrapper, askFabButtonStyle]} key="fab-ask">
              <GlassActionPill
                label="Ask"
                iconName="chatbubbles-outline"
                onPress={handleAskPressFab}
                disabled={askDisabled}
              />
            </Animated.View>

            {source?.type !== 'audio' && (
              <Animated.View style={[styles.expandedButtonWrapper, listenFabButtonStyle]} key="fab-listen">
                <GlassActionPill
                  label={listenLabel}
                  iconName={listenIcon}
                  onPress={handleListenPressFab}
                  disabled={isGeneratingTTS}
                />
              </Animated.View>
            )}

            <Animated.View style={[styles.expandedButtonWrapper, isTranscriptSource && styles.expandedButtonWrapperLast, speedFabButtonStyle]} key="fab-read">
              <GlassActionPill
                label="Speed Read"
                iconName="flash"
                onPress={handleReadPressFab}
                disabled={readDisabled}
              />
            </Animated.View>

            {/* Edit button - Hidden for audio, URL, and YouTube sources */}
            {!isTranscriptSource && (
              <Animated.View style={[styles.expandedButtonWrapper, styles.expandedButtonWrapperLast, editFabButtonStyle]} key="fab-edit">
                <GlassActionPill
                  label={editLabel}
                  iconName={editIcon}
                  onPress={handleEditPressFab}
                  disabled={editDisabled}
                />
              </Animated.View>
            )}
          </Animated.View>

          <Animated.View
            pointerEvents="auto"
            style={[styles.collapsedFabContainer, collapsedFabAnimatedStyle]}
          >
            <Pressable
              onPress={() => setFabExpanded((prev) => !prev)}
              style={({ pressed }) => [
                styles.collapsedFabPressable,
                pressed && styles.collapsedFabPressablePressed,
              ]}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <View style={[styles.collapsedFabBlur, { width: '100%', height: '100%', overflow: 'hidden' }]}>
                <BlurView intensity={26} tint="light" style={StyleSheet.absoluteFill} />
                <LinearGradient
                  colors={['rgba(255,255,255,0.12)', 'rgba(255,255,255,0.06)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[StyleSheet.absoluteFill, styles.glassActionPillFallbackBorder]}
                />
                <View
                  pointerEvents="none"
                  style={styles.collapsedFabContent}
                >
                  <Ionicons
                    name={fabExpanded ? 'close' : 'menu'}
                    size={24}
                    color="#FFFFFF"
                  />
                </View>
              </View>
            </Pressable>
          </Animated.View>
        </Animated.View>
      )}

      {/* Ask FAB for Study tab */}
      {viewMode === 'study' && !showAskView && (
        <TouchableOpacity
          style={[styles.studyAskFab, { bottom: bottomSpacing + 20 }]}
          onPress={handleAskPress}
          activeOpacity={0.8}
        >
          {LIQUID_GLASS_AVAILABLE ? (
            <LiquidGlassView
              style={[styles.studyAskFabBlur, { borderRadius: 28 }]}
              effect="regular"
              colorScheme="dark"
              interactive={true}
            >
              <LinearGradient
                colors={['rgba(100, 150, 255, 0.15)', 'rgba(255, 255, 255, 0.05)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.studyAskFabContent}
              >
                <Ionicons name="chatbubbles-outline" size={28} color="#FFFFFF" />
              </LinearGradient>
            </LiquidGlassView>
          ) : (
            <View style={[styles.studyAskFabBlur, { borderRadius: 28, overflow: 'hidden' }]}>
              <BlurView intensity={40} tint="dark" style={StyleSheet.absoluteFill} />
              <LinearGradient
                colors={['rgba(100, 150, 255, 0.15)', 'rgba(255, 255, 255, 0.05)']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.studyAskFabContent}
              >
                <Ionicons name="chatbubbles-outline" size={28} color="#FFFFFF" />
              </LinearGradient>
            </View>
          )}
        </TouchableOpacity>
      )}

      {/* Backdrop glass effect that extends into tab bar */}
      {viewMode === 'reader' && hasBottomPlayer && (
        <View style={[styles.overlapBackgroundWrapper, { bottom: 16 + insets.bottom }]} pointerEvents="none">
          <BlurView intensity={40} tint="light" style={[styles.overlapSimpleBlur, { width: glassWidth, height: overlapGlassHeight }]} />
        </View>
      )}

      {/* Bottom-docked MiniPlayer: visible for audio sources and TTS playback */}
      {viewMode === 'reader' && hasBottomPlayer && (
        <View pointerEvents="box-none" style={[styles.bottomBarWrapper, { bottom: bottomOffset }]}>
          {/* Full-width bottom background with curved top */}
          <View
            style={[styles.bottomBackground, { paddingBottom: insets.bottom }]}
          >
            <View style={styles.bottomPlayerInner}>
              <BottomMiniPlayer
                podcastTitle={source?.type === 'audio' ? 'Audio Recording' : 'Text-to-Speech'}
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
          </View>
        </View>
      )}

      {/* Reveal button when player hidden */}
      {viewMode === 'reader' && shouldShowRevealButton && (
        <View pointerEvents="box-none" style={[styles.bottomBarWrapper, { bottom: bottomOffset }]}>
          <View
            style={[styles.bottomBackground, { paddingBottom: insets.bottom }]}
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
                <Text style={styles.showPlayerText}>Show Audio Player</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      )}

      {/* Transcription Warning Alert */}
      <AlmaAlert
        visible={showTranscriptionWarningAlert}
        title="Long Audio Detected"
        message="Transcription may take some time. The app needs to be open during transcription. Would you like to continue now?"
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

      {/* Annotation Preview Modal */}
      <Modal
        visible={showAnnotationModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowAnnotationModal(false)}
      >
        <Pressable
          style={styles.modalContainer}
          onPress={() => setShowAnnotationModal(false)}
        >
          <Pressable
            onPress={(e) => e.stopPropagation()}
          >
            <BlurView intensity={35} tint="dark" style={styles.modalContent}>
              {/* Minimal Header */}
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Annotation</Text>
                <TouchableOpacity
                  style={styles.closeButton}
                  onPress={() => setShowAnnotationModal(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                >
                  <Ionicons name="close" size={22} color="rgba(255, 255, 255, 0.5)" />
                </TouchableOpacity>
              </View>

              {selectedAnnotation && (
                <View style={styles.modalBody}>
                  {/* Referenced Text */}
                  <View style={styles.referenceSection}>
                    <Text style={styles.referenceLabel}>Referenced Text</Text>
                    <View style={styles.referenceTextCard}>
                      <Text style={styles.referenceText}>
                        {selectedAnnotation.fullReferenceText}
                      </Text>
                    </View>
                  </View>

                  {/* Note */}
                  <View style={styles.noteSection}>
                    <Text style={styles.noteLabel}>Your Note</Text>
                    <View style={styles.noteTextCard}>
                      {selectedAnnotation.content ? (
                        <Text style={styles.noteText}>{selectedAnnotation.content}</Text>
                      ) : (
                        <Text style={styles.emptyNoteText}>No note added yet</Text>
                      )}
                    </View>
                  </View>
                </View>
              )}

              {/* Action Button */}
              <TouchableOpacity
                style={styles.jumpToNoteButton}
                onPress={handleJumpToNoteInStudy}
                activeOpacity={0.85}
              >
                <Text style={styles.jumpToNoteButtonText}>Jump to Note</Text>
                <Ionicons name="arrow-forward" size={16} color="#98DDE4" />
              </TouchableOpacity>
            </BlurView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Full-Screen Photo Viewer Modal with Zoom */}
      <Modal
        visible={showFullScreenPhoto}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowFullScreenPhoto(false)}
      >
        <View style={styles.fullScreenPhotoContainer}>
          <TouchableOpacity
            style={styles.fullScreenPhotoCloseButton}
            onPress={() => setShowFullScreenPhoto(false)}
          >
            <Ionicons name="close" size={32} color="#FFFFFF" />
          </TouchableOpacity>

          <ScrollView
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            scrollEnabled={photoPaths.length > 1}
            contentOffset={{ x: (selectedPhotoIndex ?? 0) * Dimensions.get('window').width, y: 0 }}
            onMomentumScrollEnd={(event) => {
              const offsetX = event.nativeEvent.contentOffset.x;
              const width = Dimensions.get('window').width;
              const index = Math.round(offsetX / width);
              setSelectedPhotoIndex(index);
            }}
            scrollEventThrottle={16}
          >
            {photoPaths.map((photoPath, index) => (
              <View key={index} style={styles.fullScreenPhotoPage}>
                <ScrollView
                  contentContainerStyle={styles.zoomableImageContainer}
                  maximumZoomScale={3}
                  minimumZoomScale={1}
                  showsHorizontalScrollIndicator={false}
                  showsVerticalScrollIndicator={false}
                >
                  <Image
                    source={{ uri: photoPath }}
                    style={styles.fullScreenPhoto}
                    resizeMode="contain"
                  />
                </ScrollView>
              </View>
            ))}
          </ScrollView>

          {photoPaths.length > 1 && (
            <View style={styles.fullScreenPhotoIndicator}>
              <Text style={styles.fullScreenPhotoText}>
                {(selectedPhotoIndex ?? 0) + 1} / {photoPaths.length}
              </Text>
            </View>
          )}
        </View>
      </Modal>

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  headerContainer: {
    marginHorizontal: 20,
    marginTop: 8,
    marginBottom: 12,
  },
  title: {
    fontSize: 22,
    fontWeight: '400',
    color: '#FFFFFF',
    textAlign: 'center',
    fontFamily: Platform.select({
      ios: 'Georgia',
      android: 'serif',
      default: 'Georgia',
    }),
  },
  titleInput: {
    padding: 0,
    borderWidth: 0,
    borderColor: 'transparent',
    backgroundColor: 'transparent',
    outlineStyle: 'none',
    outlineWidth: 0,
    outlineColor: 'transparent',
    outlineOffset: 0,
    shadowColor: 'transparent',
    shadowOpacity: 0,
    shadowRadius: 0,
  },
  contentContainer: {
    flex: 1,
  },
  content: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    fontSize: 16,
    color: '#999',
    marginTop: 16,
  },
  contentText: {
    fontSize: 16,
    lineHeight: 24,
    color: '#FFFFFF',
    marginBottom: 24,
  },
  editableText: {
    fontSize: 16,
    lineHeight: 24,
    color: '#FFFFFF',
    marginBottom: 24,
    padding: 0,
    borderWidth: 0,
    backgroundColor: 'transparent',
    minHeight: 200,
    borderColor: 'transparent',
  } as any,
  actionBarContainer: {
    marginBottom: 16,
  },
  actionBarRow: {
    flexDirection: 'row',
    gap: 8,
  },
  focusActionPressable: {
    flex: 1,
    height: 72,
    borderRadius: 16,
  },
  focusActionPressablePressed: {
    transform: [{ scale: 0.96 }],
  },
  focusActionPressableDisabled: {
    opacity: 0.5,
  },
  focusActionContainer: {
    flex: 1,
    width: '100%',
    height: '100%',
    borderRadius: 16,
    overflow: 'hidden',
  },
  focusActionShadow: {
    position: 'absolute',
    top: 6,
    left: 6,
    right: 6,
    bottom: 8,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    shadowColor: 'rgba(0, 0, 0, 0.85)',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.32,
    shadowRadius: 16,
    opacity: 0.85,
  },
  focusActionShadowDisabled: {
    opacity: 0.5,
  },
  focusActionGradient: {
    flex: 1,
    borderRadius: 16,
    padding: 1.6,
    overflow: 'hidden',
  },
  focusActionGradientDisabled: {
    opacity: 0.75,
  },
  focusActionSheen: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 14,
  },
  focusActionInner: {
    flex: 1,
    borderRadius: 14,
    backgroundColor: 'rgba(15, 20, 32, 0.82)',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 8,
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.12)',
  },
  focusActionInnerDisabled: {
    backgroundColor: 'rgba(15, 20, 30, 0.6)',
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  focusActionTextGroup: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  focusActionHint: {
    color: 'rgba(255, 255, 255, 0.48)',
    fontSize: 8,
    fontWeight: '600',
    letterSpacing: 0.45,
    textTransform: 'uppercase',
  },
  focusActionHintDisabled: {
    color: 'rgba(255, 255, 255, 0.32)',
  },
  focusActionLabel: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.1,
    lineHeight: 18,
    textAlign: 'center',
  },
  focusActionLabelDisabled: {
    color: 'rgba(255, 255, 255, 0.4)',
  },
  readerControls: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 10,
  },
  controlButtonBorder: {
    borderRadius: 12,
    padding: 1,
  },
  controlButton: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#000000',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 11,
    overflow: 'hidden',
  },
  buttonFogOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    pointerEvents: 'none',
  },
  controlButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '500',
  },
  collapsedFabPressable: {
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  collapsedFabPressablePressed: {
    opacity: 0.88,
  },
  collapsedFabBlur: {
    flex: 1,
    borderRadius: 28,
    justifyContent: 'center',
    alignItems: 'center',
    overflow: 'hidden',
  },
  collapsedFabFallbackBorder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  collapsedFabContent: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  collapsedFabLiquid: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.20)',
  },
  fabBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 998,
    backgroundColor: 'rgba(5, 12, 16, 0.28)',
  },
  controlsFab: {
    position: 'absolute',
    zIndex: 999,
    pointerEvents: 'box-none',
  },
  bottomPlayerContainer: {
    position: 'absolute',
    left: 0,
    right: 0,
    // bottom set dynamically
    paddingHorizontal: 0,
    zIndex: 950,
  },
  bottomBarWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 2000,
    elevation: 20,
  },
  bottomBackground: {
    backgroundColor: 'transparent',
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 0,
    elevation: 20,
  },
  bottomPlayerInner: {
    paddingHorizontal: 0,
    alignItems: 'center',
  },
  overlapBackgroundWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 10,
  },
  overlapSimpleBlur: {
    position: 'absolute',
    bottom: 0,
    borderRadius: 32,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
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
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  showPlayerText: {
    color: '#98DDE4',
    fontSize: 14,
    fontWeight: '600',
  },
  collapsedFabContainer: {
    position: 'absolute',
    bottom: 0,
    right: 0,
  },
  collapsedGlassPressable: {
    position: 'relative',
    width: 68,
    height: 68,
    borderRadius: 34,
    overflow: 'hidden',
    justifyContent: 'center',
    alignItems: 'center',
  },
  collapsedGlassPressablePressed: {
    opacity: 0.92,
  },
  collapsedGlassPressableActive: {
    opacity: 0.88,
  },
  collapsedGlassShadow: {
    position: 'absolute',
    top: 8,
    left: 6,
    right: 6,
    bottom: 6,
    borderRadius: 34,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    shadowColor: 'rgba(0, 0, 0, 0.95)',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.4,
    shadowRadius: 24,
  },
  collapsedGlassBaseBlur: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 34,
    overflow: 'hidden',
    backgroundColor: 'rgba(10, 16, 22, 0.88)',
  },
  collapsedGlassMidBlur: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    bottom: 1,
    borderRadius: 33,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
  },
  collapsedGlassDistortion: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    transform: [{ skewX: '0.5deg' }, { skewY: '-0.3deg' }],
  },
  collapsedGlassChromatic: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 34,
    opacity: 0.08,
  },
  collapsedGlassRed: {
    backgroundColor: 'rgba(255, 0, 120, 0.6)',
    borderWidth: 1,
    borderColor: 'rgba(255, 50, 150, 0.35)',
    transform: [{ translateX: -0.7 }, { translateY: 0.3 }],
  },
  collapsedGlassGreen: {
    backgroundColor: 'rgba(0, 255, 160, 0.6)',
    borderWidth: 1,
    borderColor: 'rgba(80, 255, 180, 0.3)',
    transform: [{ translateX: 0.5 }, { translateY: -0.5 }],
  },
  collapsedGlassBlue: {
    backgroundColor: 'rgba(120, 0, 255, 0.6)',
    borderWidth: 1,
    borderColor: 'rgba(150, 50, 255, 0.35)',
    transform: [{ translateX: 0.8 }, { translateY: 0.5 }],
  },
  collapsedGlassIridescent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 34,
    opacity: 0.75,
  },
  collapsedGlassSurface: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 34,
    overflow: 'hidden',
    borderWidth: 1.4,
    borderColor: 'rgba(255, 255, 255, 0.32)',
  },
  collapsedGlassSurfaceInner: {
    flex: 1,
    width: '100%',
    height: '100%',
    borderRadius: 34,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(15, 24, 30, 0.72)',
  },
  expandedFabContainer: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    alignItems: 'flex-end',
    minWidth: 200,
    overflow: 'visible',
  },
  expandedButtonWrapper: {
    alignItems: 'flex-end',
    width: '100%',
    marginBottom: 16,
    overflow: 'visible',
  },
  expandedButtonWrapperLast: {
    marginBottom: 76,
  },
  // Glass Action Pill styles (bottom fixed pills) - simple single-layer bright glass
  glassActionPillContainer: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 12,
    zIndex: 998,
    pointerEvents: 'box-none',
  },
  glassActionPillPressable: {
    height: 44,
    borderRadius: 24,
    overflow: 'hidden',
  },
  glassActionPillPressablePressed: {
    opacity: 0.88,
  },
  glassActionPillPressableDisabled: {
    opacity: 0.6,
  },
  glassActionPillBlur: {
    flex: 1,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  glassActionPillFallbackBorder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  glassActionPillFallbackShadow: {
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.45,
    shadowRadius: 20,
    elevation: 6,
  },
  glassActionPillContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  glassActionPillLiquid: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.18)',
  },
  glassActionPillContentDisabled: {
    opacity: 0.7,
  },
  glassActionPillText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  glassActionPillTextDisabled: {
    color: 'rgba(255, 255, 255, 0.55)',
  },
  askModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'flex-end',
  },
  askModalBackdropTouchable: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  askModalContent: {
    marginHorizontal: spacing(18),
    marginBottom: spacing(18),
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: 'rgba(10, 10, 10, 0.85)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.4,
    shadowRadius: 20,
  },
  askModalInner: {
    flex: 1,
  },
  askModalHeader: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 4,
    position: 'relative',
  },
  askModalHandle: {
    alignSelf: 'center',
    width: 36,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    marginBottom: 8,
  },
  askModalCloseButton: {
    position: 'absolute',
    right: 8,
    top: 4,
  },
  buttonCircleBackground: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.98)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  keyboardAccessory: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(10, 10, 10, 0.95)',
    borderTopWidth: 1,
    borderTopColor: 'rgba(152, 221, 228, 0.15)',
  },
  keyboardAccessoryInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 8,
  },
  undoRedoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  undoRedoButton: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  undoRedoButtonDisabled: {
    opacity: 0.4,
  },
  editModeButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cancelButton: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  cancelButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '500',
    letterSpacing: 0.2,
  },
  doneButton: {
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
  },
  doneButtonText: {
    color: '#98DDE4',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  saveButtonBorder: {
    borderRadius: 10,
    padding: 1.5,
  },
  saveButton: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8.5,
    overflow: 'hidden',
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  transcribeContainer: {
    marginTop: 32,
    marginBottom: 24,
    alignItems: 'center',
  },
  transcribeButtonBorder: {
    borderRadius: 10,
    padding: 1.5,
    shadowColor: 'rgba(152, 221, 228, 0.4)',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 3,
  },
  transcribeButton: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    paddingVertical: 10,
    paddingHorizontal: 32,
    borderRadius: 8.5,
    overflow: 'hidden',
    gap: 8,
    minWidth: 200,
  },
  transcribeButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  transcribeHint: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
    marginTop: 8,
  },
  audioEmptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingTop: 40,
    paddingBottom: 60,
    paddingHorizontal: 40,
  },
  audioEmptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    marginTop: 16,
    marginBottom: 8,
  },
  audioEmptyHint: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    lineHeight: 20,
  },
  transcriptIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 0,
    marginBottom: 20,
    gap: 12,
  },
  transcriptBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.25)',
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 6,
  },
  transcriptTextContainer: {
    flex: 1,
    gap: 2,
  },
  transcriptLabel: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  transcriptSubtitle: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.45)',
    fontWeight: '400',
    letterSpacing: 0.2,
  },
  successBanner: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 18,
    backgroundColor: 'rgba(169, 243, 255, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(173, 244, 255, 0.85)',
    gap: 12,
    zIndex: 20,
    shadowColor: '#55E7FF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
    elevation: 12,
  },
  successIconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 52, 60, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successBannerText: {
    flex: 1,
    color: '#00272D',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  documentPreviewButton: {
    padding: 20,
    marginBottom: 24,
    backgroundColor: 'rgba(152, 221, 228, 0.06)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.15)',
  },
  documentPreviewContent: {
    gap: 8,
  },
  documentHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  documentTypeBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
  },
  documentTypeBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  documentPreviewTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.1,
    lineHeight: 24,
  },
  documentPreviewSubtitle: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.5)',
    fontWeight: '500',
  },
  urlPreviewButton: {
    padding: 12,
    marginBottom: 16,
    backgroundColor: 'rgba(152, 221, 228, 0.06)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.15)',
  },
  urlPreviewContent: {
    gap: 4,
  },
  urlHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  faviconImage: {
    width: 28,
    height: 28,
    borderRadius: 4,
  },
  faviconPlaceholder: {
    width: 28,
    height: 28,
    borderRadius: 4,
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  urlPreviewTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.05,
    lineHeight: 18,
  },
  urlPreviewUrl: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
    fontWeight: '500',
  },
  youtubeWrapper: {
    width: '100%',
    marginBottom: 24,
  },
  youtubeContainer: {
    width: '100%',
    height: 250,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: '#000',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    marginBottom: 12,
  },
  youtubeWebView: {
    flex: 1,
    backgroundColor: '#000',
  },
  openYoutubeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    gap: 8,
  },
  openYoutubeText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
  },
  headerInfoContainer: {
    marginTop: 12,
  },
  readTimeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    marginHorizontal: 4,
    gap: 6,
  },
  readTimeText: {
    fontSize: 12,
    color: '#98DDE4',
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  progressBarContainer: {
    marginHorizontal: 4,
  },
  progressBarBackground: {
    height: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 1,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#98DDE4',
    borderRadius: 1,
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.6,
    shadowRadius: 2,
    elevation: 2,
  },
  textContainer: {
    position: 'relative',
  },
  textLayerWrapper: {
    position: 'relative',
  },
  measurementText: {
    // Use same typography as editableText, but invisible and not affecting layout
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    fontSize: 16,
    lineHeight: 24,
    color: 'transparent',
    padding: 0,
    backgroundColor: 'transparent',
    pointerEvents: 'none',
  },
  highlightOverlayContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 10,
  },
  highlightLineOverlay: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 235, 59, 0.18)',
    borderRadius: 4,
  },
  activeHighlightLineOverlay: {
    backgroundColor: 'rgba(152, 221, 228, 0.25)',
  },

  // Modal styles for annotation preview
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 28,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  modalContent: {
    borderRadius: 20,
    alignSelf: 'stretch',
    minWidth: 320,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.4,
    shadowRadius: 24,
    elevation: 16,
    overflow: 'hidden',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingTop: 22,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.06)',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  closeButton: {
    width: 30,
    height: 30,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBody: {
    paddingHorizontal: 22,
    paddingVertical: 18,
    flexShrink: 0,
  },
  referenceSection: {
    marginBottom: 20,
  },
  referenceLabel: {
    fontSize: 11,
    color: 'rgba(152, 221, 228, 0.7)',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 9,
  },
  referenceTextCard: {
    backgroundColor: 'rgba(152, 221, 228, 0.06)',
    borderRadius: 12,
    padding: 15,
    borderLeftWidth: 2,
    borderLeftColor: 'rgba(152, 221, 228, 0.4)',
  },
  referenceText: {
    fontSize: 15,
    color: 'rgba(255, 255, 255, 0.85)',
    lineHeight: 21,
    fontStyle: 'italic',
  },
  noteSection: {
    marginBottom: 18,
  },
  noteLabel: {
    fontSize: 11,
    color: 'rgba(152, 221, 228, 0.7)',
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 9,
  },
  noteTextCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 12,
    padding: 15,
    minHeight: 70,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.06)',
  },
  noteText: {
    fontSize: 15,
    color: '#FFFFFF',
    lineHeight: 22,
  },
  emptyNoteText: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.35)',
    fontStyle: 'italic',
  },
  jumpToNoteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: 'rgba(152, 221, 228, 0.12)',
    marginHorizontal: 22,
    marginTop: 6,
    marginBottom: 22,
    paddingVertical: 14,
    paddingHorizontal: 22,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
  },
  jumpToNoteButtonText: {
    color: '#98DDE4',
    fontSize: 15,
    fontWeight: '600',
  },
  photoGalleryContainer: {
    marginVertical: 0,
    marginTop: 8,
    marginBottom: 16,
    paddingHorizontal: 0,
  },
  stackedCardsWrapper: {
    width: '100%',
    paddingHorizontal: 20,
  },
  photoHeaderOverlay: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
    paddingHorizontal: 4,
  },
  photoGalleryTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  stackedCardsContainer: {
    height: 430,
    width: '100%',
    position: 'relative',
    justifyContent: 'center',
    alignItems: 'center',
  },
  stackedCard: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#0A0A0A',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  stackedCardImage: {
    width: '100%',
    height: '100%',
  },
  cardGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '30%',
  },
  photoCountBadge: {
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
  },
  photoCountText: {
    color: '#98DDE4',
    fontSize: 16,
    fontWeight: '700',
  },
  tapToViewHint: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
  },
  tapToViewText: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 14,
    fontWeight: '500',
  },
  // Full-screen photo modal styles
  fullScreenPhotoContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  fullScreenPhotoCloseButton: {
    position: 'absolute',
    top: 80,
    left: 20,
    zIndex: 10,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: 20,
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreenPhotoPage: {
    width: Dimensions.get('window').width,
    height: Dimensions.get('window').height,
    justifyContent: 'center',
    alignItems: 'center',
  },
  zoomableImageContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  fullScreenPhoto: {
    width: Dimensions.get('window').width,
    height: Dimensions.get('window').height,
  },
  fullScreenPhotoIndicator: {
    position: 'absolute',
    bottom: 60,
    alignSelf: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  fullScreenPhotoText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
  studyAskFab: {
    position: 'absolute',
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    elevation: 8,
  },
  studyAskFabBlur: {
    width: '100%',
    height: '100%',
    borderRadius: 28,
    overflow: 'hidden',
  },
  studyAskFabContent: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 30, 40, 0.4)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    borderRadius: 28,
  },
});
