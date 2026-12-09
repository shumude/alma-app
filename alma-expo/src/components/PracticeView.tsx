import React, { useState, useEffect, useRef } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Animated,
  Modal,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Source, SummaryNode, Flashcard, QuizQuestion, isApiError, FlashcardsData, QuizData } from '../types';
import { api, ImageData } from '../services/api';
import { storageService } from '../services/storage';
import { supabase } from '../config/supabase';
import { storageSettings } from '../services/storageSettings';
import AlmaAlert from './AlmaAlert';
import LiquidGlassCloseButton from './LiquidGlassCloseButton';
import { dimensions, spacing, fontSize, moderateScale } from '../utils/responsive';
import { theme } from '../styles/theme';
import { loadPhotosAsBase64 } from '../services/imageLoader';
import { AdModal } from './AdModal';
import { useUsageTracking } from '../contexts/UsageTrackingContext';

interface PracticeViewProps {
  source: Source;
  nodes: SummaryNode[];
  sourceContent: string;
}

type PracticeMode = 'menu' | 'flashcards' | 'quiz';
type FlashcardSide = 'question' | 'answer';

export default function PracticeView({
  source,
  nodes,
  sourceContent,
}: PracticeViewProps) {
  const [practiceMode, setPracticeMode] = useState<PracticeMode>('menu');
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [quizQuestions, setQuizQuestions] = useState<QuizQuestion[]>([]);
  const [currentCardIndex, setCurrentCardIndex] = useState(0);
  const [cardSide, setCardSide] = useState<FlashcardSide>('question');
  const [currentQuizIndex, setCurrentQuizIndex] = useState(0);
  const [selectedAnswer, setSelectedAnswer] = useState<number | null>(null);
  const [quizScore, setQuizScore] = useState(0);
  const [showQuizResult, setShowQuizResult] = useState(false);
  const [answerSubmitted, setAnswerSubmitted] = useState(false);
  const [wrongAnswers, setWrongAnswers] = useState<Array<{
    question: QuizQuestion;
    userAnswer: number;
  }>>([]);
  const [reviewMode, setReviewMode] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [showTranscriptAlert, setShowTranscriptAlert] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [isLoadingExisting, setIsLoadingExisting] = useState(false);
  const [showExplanation, setShowExplanation] = useState(false);
  const [sourceImages, setSourceImages] = useState<ImageData[]>([]);
  const generationCheckInterval = useRef<NodeJS.Timeout | null>(null);
  const [showAdModal, setShowAdModal] = useState(false);
  const pendingPracticeRetry = useRef<() => void>();
  const { refreshUsage } = useUsageTracking();

  // Animation values
  const flipAnimation = useRef(new Animated.Value(0)).current;

  // Load existing practice materials on mount
  useEffect(() => {
    loadExistingPractice();
    checkForOngoingGeneration();
  }, [source.id]);

  // Clean up interval on unmount
  useEffect(() => {
    return () => {
      if (generationCheckInterval.current) {
        clearInterval(generationCheckInterval.current);
      }
    };
  }, []);

  // Load images if photo source
  useEffect(() => {
    const loadImages = async () => {
      if (source.type === 'photo' && source.photo_content_ids && source.photo_content_ids.length > 0) {
        try {
          const images = await loadPhotosAsBase64(source.photo_content_ids);
          setSourceImages(images);
        } catch (error) {
          console.error('Error loading photo images:', error);
        }
      }
    };
    loadImages();
  }, [source.id, source.type, source.photo_content_ids]);

  // Check if practice generation is ongoing for this source
  const checkForOngoingGeneration = async () => {
    try {
      const key = `practice_generation_${source.id}`;
      const data = await AsyncStorage.getItem(key);

      if (data) {
        const { startTime } = JSON.parse(data);
        console.log('🔄 [PRACTICE-VIEW] Found ongoing generation from', new Date(startTime));

        // Set generating state
        setIsGenerating(true);

        // Start polling for completion (check every 3 seconds)
        generationCheckInterval.current = setInterval(async () => {
          try {
            // Refresh source metadata to check if files are ready
            await storageSettings.loadSettings();
            const isLocalMode = storageSettings.isLocalOnly();

            let updatedSource: Source | null = null;

            if (isLocalMode) {
              updatedSource = await storageService.localStorage.loadSourceMetadata(source.id);
            } else {
              const { data: sourceData, error } = await supabase
                .from('sources')
                .select('*')
                .eq('id', source.id)
                .single();

              if (!error && sourceData) {
                updatedSource = sourceData;
              }
            }

            // Check if practice files are now available
            if (updatedSource?.flashcards_file && updatedSource?.quiz_file) {
              console.log('✅ [PRACTICE-VIEW] Generation completed, loading results');

              // Clear the generation tracking
              await AsyncStorage.removeItem(key);

              // Stop polling
              if (generationCheckInterval.current) {
                clearInterval(generationCheckInterval.current);
                generationCheckInterval.current = null;
              }

              // Update source with new data
              source.flashcards_file = updatedSource.flashcards_file;
              source.quiz_file = updatedSource.quiz_file;

              // Load the practice materials
              await loadExistingPractice();

              // Clear generating state
              setIsGenerating(false);
            }
          } catch (error) {
            console.error('❌ [PRACTICE-VIEW] Error checking generation status:', error);
          }
        }, 3000);
      }
    } catch (error) {
      console.error('❌ [PRACTICE-VIEW] Error checking for ongoing generation:', error);
    }
  };

  // Load existing practice materials from storage
  const loadExistingPractice = async () => {
    // Check if practice files exist in source metadata
    if (!source.flashcards_file && !source.quiz_file) {
      console.log('🎯 [PRACTICE-VIEW] No existing practice materials found');
      return;
    }

    setIsLoadingExisting(true);

    try {
      console.log('📦 [PRACTICE-VIEW] Loading existing practice materials...');

      await storageSettings.loadSettings();
      const isLocalMode = storageSettings.isLocalOnly();

      // Load flashcards if available
      if (source.flashcards_file) {
        try {
          if (isLocalMode || source.flashcards_file.startsWith('local://')) {
            // Load from local storage
            const flashcardsData = await storageService.localStorage.loadPracticeFlashcards(source.id);
            setFlashcards(flashcardsData.items);
            console.log('✅ [PRACTICE-VIEW] Loaded', flashcardsData.items.length, 'flashcards from local storage');
          } else {
            // Download from cloud
            const flashcardsContent = await storageService.downloadContent(source.flashcards_file);
            const flashcardsData: FlashcardsData = JSON.parse(flashcardsContent);
            setFlashcards(flashcardsData.items);
            console.log('✅ [PRACTICE-VIEW] Loaded', flashcardsData.items.length, 'flashcards from cloud');
          }
        } catch (error) {
          console.warn('⚠️ [PRACTICE-VIEW] Local flashcards missing or unreadable, trying cloud if available:', error);
          // Fallback: if local load failed but we have a cloud path, try downloading
          try {
            if (source.flashcards_file && !source.flashcards_file.startsWith('local://')) {
              const flashcardsContent = await storageService.downloadContent(source.flashcards_file);
              const flashcardsData: FlashcardsData = JSON.parse(flashcardsContent);
              setFlashcards(flashcardsData.items);
              console.log('✅ [PRACTICE-VIEW] Fallback loaded', flashcardsData.items.length, 'flashcards from cloud');
            }
          } catch (fallbackError) {
            console.error('❌ [PRACTICE-VIEW] Fallback failed to load flashcards from cloud:', fallbackError);
          }
        }
      }

      // Load quiz if available
      if (source.quiz_file) {
        try {
          if (isLocalMode || source.quiz_file.startsWith('local://')) {
            // Load from local storage
            const quizData = await storageService.localStorage.loadPracticeQuiz(source.id);
            setQuizQuestions(quizData.questions);
            console.log('✅ [PRACTICE-VIEW] Loaded', quizData.questions.length, 'quiz questions from local storage');
          } else {
            // Download from cloud
            const quizContent = await storageService.downloadContent(source.quiz_file);
            const quizData: QuizData = JSON.parse(quizContent);
            setQuizQuestions(quizData.questions);
            console.log('✅ [PRACTICE-VIEW] Loaded', quizData.questions.length, 'quiz questions from cloud');
          }
        } catch (error) {
          console.warn('⚠️ [PRACTICE-VIEW] Local quiz missing or unreadable, trying cloud if available:', error);
          // Fallback: if local load failed but we have a cloud path, try downloading
          try {
            if (source.quiz_file && !source.quiz_file.startsWith('local://')) {
              const quizContent = await storageService.downloadContent(source.quiz_file);
              const quizData: QuizData = JSON.parse(quizContent);
              setQuizQuestions(quizData.questions);
              console.log('✅ [PRACTICE-VIEW] Fallback loaded', quizData.questions.length, 'quiz questions from cloud');
            }
          } catch (fallbackError) {
            console.error('❌ [PRACTICE-VIEW] Fallback failed to load quiz from cloud:', fallbackError);
          }
        }
      }
    } catch (error) {
      console.error('❌ [PRACTICE-VIEW] Error loading existing practice:', error);
    } finally {
      setIsLoadingExisting(false);
    }
  };

  // Generate practice materials (both flashcards and quiz)
  const generatePractice = async () => {
    // Check if audio source has transcript
    if (source.type === 'audio' && !sourceContent.trim()) {
      setShowTranscriptAlert(true);
      return;
    }

    // For photo sources, skip content size check since they use images
    if (source.type !== 'photo') {
      // Check content size and warn user if it will be truncated
      const { checkContentSizeAndWarn } = await import('../utils/contentSizeWarning');
      const shouldContinue = await checkContentSizeAndWarn(sourceContent.length);
      if (!shouldContinue) {
        console.log('📥 [PRACTICE] User cancelled due to content size warning');
        return;
      }
    }

    setIsGenerating(true);
    setGenerationError(null);

    // Mark generation as started in AsyncStorage for persistence
    const generationKey = `practice_generation_${source.id}`;
    try {
      await AsyncStorage.setItem(generationKey, JSON.stringify({
        startTime: Date.now(),
        sourceId: source.id
      }));
      console.log('💾 [PRACTICE-VIEW] Saved generation state to AsyncStorage');
    } catch (error) {
      console.warn('⚠️ [PRACTICE-VIEW] Failed to save generation state:', error);
    }

    try {
      console.log('🎯 [PRACTICE-VIEW] Generating practice materials for source:', source.id);

      // Call the unified API that generates both flashcards and quiz
      // Pass images if this is a photo source
      const result = source.type === 'photo' && sourceImages.length > 0
        ? await api.generatePractice(source.id, 15, 10, '', sourceImages)
        : await api.generatePractice(source.id, 15, 10, sourceContent);

      if (isApiError(result)) {
        console.error('❌ [PRACTICE-VIEW] API error:', result.error);

        // Check if it's an insufficient_credits error
        if (result.error === 'insufficient_credits' || result.error?.includes('insufficient_credits')) {
          // Store retry function as a new arrow function
          pendingPracticeRetry.current = () => handleGeneratePractice();

          // Show ad modal
          setShowAdModal(true);
          setIsGenerating(false);
          await AsyncStorage.removeItem(generationKey);
        } else {
          setGenerationError(result.error);
          setIsGenerating(false);
          // Clear generation state on error
          await AsyncStorage.removeItem(generationKey);
        }
        return;
      }

      console.log('✅ [PRACTICE-VIEW] Practice materials generated successfully');
      console.log('   Flashcards:', result.flashcards.total_count);
      console.log('   Quiz questions:', result.quiz.total_count);

      // Store both flashcards and quiz
      setFlashcards(result.flashcards.items);
      setQuizQuestions(result.quiz.questions);

      // Save to local storage for offline access
      try {
        await storageSettings.loadSettings();
        const isLocalMode = storageSettings.isLocalOnly();

        if (isLocalMode) {
          console.log('💾 [PRACTICE-VIEW] Saving practice materials to local storage...');
          const flashcardsPath = await storageService.localStorage.savePracticeFlashcards(source.id, result.flashcards);
          const quizPath = await storageService.localStorage.savePracticeQuiz(source.id, result.quiz);

          // Update source metadata with local file paths
          source.flashcards_file = flashcardsPath;
          source.quiz_file = quizPath;

          // Persist the source metadata locally so it survives app reload
          const updatedSource = { ...source, flashcards_file: flashcardsPath, quiz_file: quizPath };
          await storageService.localStorage.saveSourceMetadata(updatedSource);
          console.log('✅ [PRACTICE-VIEW] Practice materials saved to local storage');
        } else {
          // Update source metadata with cloud file paths
          source.flashcards_file = result.flashcardsFile;
          source.quiz_file = result.quizFile;
        }
      } catch (error) {
        console.warn('⚠️ [PRACTICE-VIEW] Failed to save to local storage, using cloud paths:', error);
        // Fall back to cloud paths
        source.flashcards_file = result.flashcardsFile;
        source.quiz_file = result.quizFile;
      }

      // Clear generation state on success
      await AsyncStorage.removeItem(generationKey);
      setIsGenerating(false);

      // Return true to indicate success
      return true;
    } catch (error) {
      console.error('❌ [PRACTICE-VIEW] Unexpected error:', error);
      setGenerationError('An unexpected error occurred. Please try again.');
      setIsGenerating(false);
      // Clear generation state on error
      await AsyncStorage.removeItem(generationKey);
      return false;
    }
  };

  // Start flashcards mode
  const startFlashcards = async () => {
    // If flashcards already generated, just show them
    if (flashcards.length > 0) {
      setPracticeMode('flashcards');
      return;
    }

    // Otherwise generate practice materials first
    const success = await generatePractice();
    if (success) {
      setPracticeMode('flashcards');
    }
  };

  // Start quiz mode
  const startQuiz = async () => {
    // If quiz already generated, just show it
    if (quizQuestions.length > 0) {
      setPracticeMode('quiz');
      return;
    }

    // Otherwise generate practice materials first
    const success = await generatePractice();
    if (success) {
      setPracticeMode('quiz');
    }
  };

  const flipCard = () => {
    // Determine target value based on current side
    const toValue = cardSide === 'question' ? 1 : 0;

    // Animate the flip
    Animated.spring(flipAnimation, {
      toValue,
      friction: 8,
      tension: 40,
      useNativeDriver: true,
    }).start();

    // Change the card side at the midpoint of the animation
    setTimeout(() => {
      setCardSide(cardSide === 'question' ? 'answer' : 'question');
    }, 150);
  };

  const nextCard = () => {
    if (currentCardIndex < flashcards.length - 1) {
      setCurrentCardIndex(currentCardIndex + 1);
      setCardSide('question');
      flipAnimation.setValue(0); // Reset animation when changing cards
    }
  };

  const prevCard = () => {
    if (currentCardIndex > 0) {
      setCurrentCardIndex(currentCardIndex - 1);
      setCardSide('question');
      flipAnimation.setValue(0); // Reset animation when changing cards
    }
  };

  const submitQuizAnswer = () => {
    if (selectedAnswer === null) {
      // Button is disabled if no answer is selected
      return;
    }

    // Show the answer feedback
    setAnswerSubmitted(true);

    const currentQuestion = quizQuestions[currentQuizIndex];
    const isCorrect = selectedAnswer === currentQuestion.correctAnswer;

    // Update score
    if (isCorrect) {
      setQuizScore(quizScore + 1);
    } else {
      // Track wrong answer
      setWrongAnswers([...wrongAnswers, {
        question: currentQuestion,
        userAnswer: selectedAnswer,
      }]);
    }
  };

  const nextQuestion = () => {
    if (currentQuizIndex < quizQuestions.length - 1) {
      setCurrentQuizIndex(currentQuizIndex + 1);
      setSelectedAnswer(null);
      setAnswerSubmitted(false);
    } else {
      setShowQuizResult(true);
      setAnswerSubmitted(false);
    }
  };

  const resetQuiz = () => {
    setCurrentQuizIndex(0);
    setSelectedAnswer(null);
    setQuizScore(0);
    setShowQuizResult(false);
    setAnswerSubmitted(false);
    setWrongAnswers([]);
    setReviewMode(false);
  };

  const renderMenu = () => (
    <ScrollView style={styles.menuContainer} showsVerticalScrollIndicator={false}>
      <Text style={styles.menuTitle}>Practice & Review</Text>
      <Text style={styles.menuSubtitle}>Test your understanding with interactive exercises</Text>

      {isLoadingExisting && (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="small" color="#98DDE4" />
          <Text style={styles.loadingText}>Loading existing practice materials...</Text>
        </View>
      )}

      <TouchableOpacity
        style={styles.menuCard}
        onPress={startFlashcards}
        disabled={isGenerating || isLoadingExisting}
        activeOpacity={0.8}
      >
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.08)', 'rgba(0, 0, 0, 0.12)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.menuCardGradient}
        >
          <View style={styles.content}>
            <View style={[styles.menuCardIconContainer, {
              shadowColor: '#4A90E2',
              shadowOpacity: 0.6,
              shadowRadius: 12,
              elevation: 12,
            }]}>
              <LinearGradient
                colors={['#4A90E2', '#7DC2C7', '#8B7EC8']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                locations={[0, 0.5, 1]}
                style={styles.menuCardIcon}
              >
                <Ionicons name="albums" size={24} color="#FFFFFF" />
              </LinearGradient>
            </View>
            <View style={styles.menuCardContent}>
              <Text style={styles.menuCardTitle}>Flashcards</Text>
              <Text style={styles.menuCardDescription}>
                Review key concepts with interactive flashcards
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={24} color="#666" />
          </View>
          {/* Iridescent overlay */}
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(74, 144, 226, 0.08)', 'rgba(125, 194, 199, 0.08)']}
            locations={[0, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iridescentOverlay}
          />
          {/* Subtle top gloss */}
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(255,255,255,0.02)', 'rgba(255,255,255,0.008)', 'rgba(255,255,255,0)']}
            locations={[0, 0.5, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.glossOverlay}
          />
        </LinearGradient>
      </TouchableOpacity>

      <TouchableOpacity
        style={styles.menuCard}
        onPress={startQuiz}
        disabled={isGenerating || isLoadingExisting}
        activeOpacity={0.8}
      >
        <LinearGradient
          colors={['rgba(255, 255, 255, 0.08)', 'rgba(0, 0, 0, 0.12)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.menuCardGradient}
        >
          <View style={styles.content}>
            <View style={[styles.menuCardIconContainer, {
              shadowColor: '#6B73E8',
              shadowOpacity: 0.6,
              shadowRadius: 12,
              elevation: 12,
            }]}>
              <LinearGradient
                colors={['#6B73E8', '#4A90E2', '#7DC2C7']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                locations={[0, 0.4, 1]}
                style={styles.menuCardIcon}
              >
                <Ionicons name="checkmark-done-circle" size={24} color="#FFFFFF" />
              </LinearGradient>
            </View>
            <View style={styles.menuCardContent}>
              <Text style={styles.menuCardTitle}>Quiz</Text>
              <Text style={styles.menuCardDescription}>
                Test your understanding with multiple choice questions
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={24} color="#666" />
          </View>
          {/* Iridescent overlay */}
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(107, 115, 232, 0.08)', 'rgba(74, 144, 226, 0.08)']}
            locations={[0, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.iridescentOverlay}
          />
          {/* Subtle top gloss */}
          <LinearGradient
            pointerEvents="none"
            colors={['rgba(255,255,255,0.02)', 'rgba(255,255,255,0.008)', 'rgba(255,255,255,0)']}
            locations={[0, 0.5, 1]}
            start={{ x: 0, y: 0 }}
            end={{ x: 0, y: 1 }}
            style={styles.glossOverlay}
          />
        </LinearGradient>
      </TouchableOpacity>

      {isGenerating && (
        <View style={styles.generatingContainer}>
          <ActivityIndicator size="large" color="#98DDE4" />
          <Text style={styles.generatingText}>Generating practice materials...</Text>
          <Text style={styles.generatingSubtext}>This may take a moment</Text>
        </View>
      )}

      {generationError && (
        <View style={styles.errorContainer}>
          <Ionicons name="alert-circle" size={24} color="#FF6B6B" />
          <Text style={styles.errorText}>{generationError}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => {
              setGenerationError(null);
              generatePractice();
            }}
          >
            <Text style={styles.retryButtonText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      )}

      {!isGenerating && !generationError && (
        <View style={styles.instructions}>
          <Text style={styles.instructionText}>
            <Ionicons name="information-circle" size={14} color="#666" /> Practice materials are generated on first use • Track your progress with quizzes
          </Text>
        </View>
      )}
    </ScrollView>
  );

  const renderFlashcards = () => {
    // Interpolate rotation values for flip animation
    const frontRotation = flipAnimation.interpolate({
      inputRange: [0, 1],
      outputRange: ['0deg', '180deg'],
    });

    const backRotation = flipAnimation.interpolate({
      inputRange: [0, 1],
      outputRange: ['180deg', '360deg'],
    });

    const frontOpacity = flipAnimation.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [1, 0, 0],
    });

    const backOpacity = flipAnimation.interpolate({
      inputRange: [0, 0.5, 1],
      outputRange: [0, 0, 1],
    });

    return (
      <View style={styles.flashcardContainer}>
        <View style={[styles.flashcardHeader, styles.practiceHeaderPadded]}>
          <LiquidGlassCloseButton
            onPress={() => setPracticeMode('menu')}
            icon="chevron-back"
            size={28}
          />
          <Text style={styles.flashcardTitle}>Flashcards</Text>
          <Text style={styles.cardCounter}>
            {currentCardIndex + 1} / {flashcards.length}
          </Text>
        </View>

        <TouchableOpacity
          style={styles.flashcard}
          onPress={flipCard}
          activeOpacity={0.9}
        >
          {/* Front side (Question) */}
          <Animated.View
            style={[
              styles.cardFace,
              {
                transform: [{ rotateY: frontRotation }],
                opacity: frontOpacity,
              },
            ]}
          >
            <View style={styles.cardContent}>
              <Text style={styles.cardLabel}>Question</Text>
              <Text style={styles.cardText}>
                {flashcards[currentCardIndex]?.question}
              </Text>
            </View>
            <Text style={styles.flipHint}>Tap to flip</Text>
          </Animated.View>

          {/* Back side (Answer) */}
          <Animated.View
            style={[
              styles.cardFace,
              styles.cardFaceBack,
              {
                transform: [{ rotateY: backRotation }],
                opacity: backOpacity,
              },
            ]}
          >
            <View style={styles.cardContent}>
              <Text style={styles.cardLabel}>Answer</Text>
              <Text style={styles.cardText}>
                {flashcards[currentCardIndex]?.answer}
              </Text>
            </View>
            <Text style={styles.flipHint}>Tap to flip</Text>
          </Animated.View>
        </TouchableOpacity>

        <View style={styles.flashcardControls}>
          <TouchableOpacity
            style={[styles.navButton, currentCardIndex === 0 && styles.navButtonDisabled]}
            onPress={prevCard}
            disabled={currentCardIndex === 0}
          >
            <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
            <Text style={styles.navButtonText}>Previous</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.flipButton} onPress={flipCard}>
            <Ionicons name="refresh" size={24} color="#98DDE4" />
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.navButton, currentCardIndex === flashcards.length - 1 && styles.navButtonDisabled]}
            onPress={nextCard}
            disabled={currentCardIndex === flashcards.length - 1}
          >
            <Text style={styles.navButtonText}>Next</Text>
            <Ionicons name="chevron-forward" size={24} color="#FFFFFF" />
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const renderQuiz = () => {
    // Review mode - show wrong answers (check this first!)
    if (reviewMode) {
      return (
        <View style={styles.reviewModeContainer}>
          {/* Sticky Header */}
          <View style={[styles.reviewHeader, styles.practiceHeaderPadded]}>
            <TouchableOpacity
              onPress={() => setReviewMode(false)}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Close review"
            >
              <Ionicons name="close" size={28} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.reviewTitle}>Review Wrong Answers</Text>
            <View style={{ width: 32 }} />
          </View>

          {/* Scrollable Content */}
          <ScrollView
            style={styles.reviewScrollView}
            contentContainerStyle={styles.reviewContentContainer}
          >
            {wrongAnswers.map((item, index) => (
              <View key={index} style={styles.reviewCard}>
                <Text style={styles.reviewCardTitle}>Question {index + 1}</Text>
                <Text style={styles.reviewQuestionText}>{item.question.question}</Text>

                <View style={styles.reviewOptionsContainer}>
                  {item.question.options.map((option, optIndex) => {
                    const isCorrect = optIndex === item.question.correctAnswer;
                    const isUserAnswer = optIndex === item.userAnswer;

                    return (
                      <View
                        key={optIndex}
                        style={[
                          styles.reviewOption,
                          isCorrect && styles.reviewOptionCorrect,
                          isUserAnswer && !isCorrect && styles.reviewOptionWrong,
                        ]}
                      >
                        <View style={styles.reviewOptionHeader}>
                          {isCorrect && (
                            <Ionicons name="checkmark-circle" size={20} color="#4CAF50" />
                          )}
                          {isUserAnswer && !isCorrect && (
                            <Ionicons name="close-circle" size={20} color="#FF6B6B" />
                          )}
                          <Text style={[
                            styles.reviewOptionText,
                            isCorrect && styles.reviewOptionTextCorrect,
                            isUserAnswer && !isCorrect && styles.reviewOptionTextWrong,
                          ]}>
                            {option}
                          </Text>
                        </View>
                        {isCorrect && (
                          <Text style={styles.reviewLabel}>Correct Answer</Text>
                        )}
                        {isUserAnswer && !isCorrect && (
                          <Text style={styles.reviewLabelWrong}>Your Answer</Text>
                        )}
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      );
    }

    // Quiz results page
    if (showQuizResult) {
      const percentage = Math.round((quizScore / quizQuestions.length) * 100);

      return (
        <View style={styles.quizMainContainer}>
          {/* Compact Header */}
          <View style={[styles.quizCompactHeader, styles.practiceHeaderPadded]}>
            <TouchableOpacity
              onPress={() => {
                setPracticeMode('menu');
                resetQuiz();
              }}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              accessibilityRole="button"
              accessibilityLabel="Back to menu"
            >
              <Ionicons name="close" size={28} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.quizCompactTitle}>Results</Text>
            <View style={{ width: 32 }} />
          </View>

          {/* Results Content */}
          <View style={styles.resultsContentArea}>
            {/* Trophy and Title */}
            <View style={styles.compactResultIconContainer}>
              <Ionicons name="trophy" size={moderateScale(56)} color={theme.colors.accent} />
            </View>
            <Text style={styles.compactResultTitle}>Quiz Complete!</Text>

            {/* Score Display */}
            <View style={styles.scoreDisplayCard}>
              <Text style={styles.scoreLabel}>YOUR SCORE</Text>
              <Text style={styles.scoreLarge}>
                {quizScore}/{quizQuestions.length}
              </Text>
              <Text style={styles.scorePercentage}>{percentage}%</Text>

              {/* Score Bars */}
              <View style={styles.scoreBarsContainer}>
                {wrongAnswers.length > 0 && (
                  <View style={styles.scoreBarRow}>
                    <View style={styles.scoreBarWrapper}>
                      <View style={[styles.scoreBar, styles.scoreBarWrong, { width: `${(wrongAnswers.length / quizQuestions.length) * 100}%` }]} />
                    </View>
                    <Text style={styles.scoreBarLabel}>{wrongAnswers.length} Wrong</Text>
                  </View>
                )}
                <View style={styles.scoreBarRow}>
                  <View style={styles.scoreBarWrapper}>
                    <View style={[styles.scoreBar, styles.scoreBarCorrect, { width: `${(quizScore / quizQuestions.length) * 100}%` }]} />
                  </View>
                  <Text style={styles.scoreBarLabel}>{quizScore} Correct</Text>
                </View>
              </View>
            </View>

            {/* Action Buttons */}
            <View style={styles.resultsActionsContainer}>
              {wrongAnswers.length > 0 && (
                <TouchableOpacity
                  style={styles.compactReviewButton}
                  onPress={() => setReviewMode(true)}
                >
                  <Ionicons name="eye-outline" size={18} color="#FFFFFF" />
                  <Text style={styles.compactReviewButtonText}>
                    Review Wrong Answers
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity style={styles.compactRetryButton} onPress={resetQuiz}>
                <Ionicons name="refresh-outline" size={18} color="#000000" />
                <Text style={styles.compactRetryButtonText}>Try Again</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      );
    }

    const currentQuestion = quizQuestions[currentQuizIndex];

    return (
      <View style={styles.quizMainContainer}>
        {/* Compact Header */}
        <View style={[styles.quizCompactHeader, styles.practiceHeaderPadded]}>
          <LiquidGlassCloseButton
            onPress={() => setPracticeMode('menu')}
            icon="chevron-back"
            size={28}
          />
          <Text style={styles.quizCompactTitle}>Quiz</Text>
          <View style={styles.quizProgressBadge}>
            <Text style={styles.quizProgressText}>
              {currentQuizIndex + 1}/{quizQuestions.length}
            </Text>
          </View>
        </View>

        {/* Scrollable Question Content */}
        <ScrollView
          style={styles.quizContentArea}
          contentContainerStyle={styles.quizContentScrollContainer}
          showsVerticalScrollIndicator={false}
        >
          {/* Question */}
          <View style={styles.compactQuestionCard}>
            <View style={styles.compactQuestionHeader}>
              <Ionicons name="help-circle-outline" size={14} color="#98DDE4" />
              <Text style={styles.compactQuestionLabel}>Question {currentQuizIndex + 1}</Text>
            </View>
            <Text style={styles.compactQuestionText}>{currentQuestion?.question}</Text>
          </View>

          {/* Options */}
          <View style={styles.compactOptionsContainer}>
            {currentQuestion?.options.map((option, index) => {
              const isCorrect = index === currentQuestion.correctAnswer;
              const isSelected = selectedAnswer === index;
              const showFeedback = answerSubmitted;

              return (
                <TouchableOpacity
                  key={index}
                  style={[
                    styles.compactOptionButton,
                    isSelected && !showFeedback && styles.modernOptionSelected,
                    showFeedback && isCorrect && styles.modernOptionCorrect,
                    showFeedback && isSelected && !isCorrect && styles.modernOptionWrong,
                  ]}
                  onPress={() => !answerSubmitted && setSelectedAnswer(index)}
                  disabled={answerSubmitted}
                  activeOpacity={0.7}
                >
                  <View style={styles.optionContent}>
                    {showFeedback && isCorrect ? (
                      <View style={styles.compactIconWrapper}>
                        <Ionicons name="checkmark-circle" size={20} color="#4CAF50" />
                      </View>
                    ) : showFeedback && isSelected && !isCorrect ? (
                      <View style={styles.compactIconWrapper}>
                        <Ionicons name="close-circle" size={20} color="#FF6B6B" />
                      </View>
                    ) : (
                      <View style={[
                        styles.compactOptionRadio,
                        isSelected && styles.modernOptionRadioSelected
                      ]}>
                        {isSelected && <View style={styles.compactOptionRadioInner} />}
                      </View>
                    )}
                    <Text style={[
                      styles.compactOptionText,
                      showFeedback && isCorrect && styles.modernOptionTextCorrect,
                      showFeedback && isSelected && !isCorrect && styles.modernOptionTextWrong,
                    ]}>
                      {option}
                    </Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </View>
        </ScrollView>

        {/* Fixed Submit Button - Lower Position */}
        <View style={styles.quizCompactFooter}>
          {!answerSubmitted ? (
            <TouchableOpacity
              style={[
                styles.modernSubmitButton,
                (selectedAnswer === null) && styles.modernSubmitButtonDisabled
              ]}
              onPress={submitQuizAnswer}
              disabled={selectedAnswer === null}
              activeOpacity={0.85}
            >
              <Ionicons
                name={selectedAnswer !== null ? "checkmark-circle-outline" : "ellipse-outline"}
                size={20}
                color={selectedAnswer !== null ? '#000000' : 'rgba(255, 255, 255, 0.65)'}
                style={styles.submitButtonIcon}
              />
              <Text style={[
                styles.modernSubmitButtonText,
                (selectedAnswer === null) && styles.modernSubmitButtonTextDisabled
              ]}>
                Submit Answer
              </Text>
            </TouchableOpacity>
          ) : (
            <View style={styles.answerSubmittedFooter}>
              {/* <TouchableOpacity
                style={styles.explanationButton}
                onPress={() => setShowExplanation(true)}
                activeOpacity={0.85}
              >
                <Ionicons name="bulb-outline" size={18} color="#98DDE4" />
                <Text style={styles.explanationButtonText}>View Explanation</Text>
              </TouchableOpacity> */}
              <TouchableOpacity
                style={styles.modernNextButton}
                onPress={nextQuestion}
                activeOpacity={0.85}
              >
                <Text style={styles.modernNextButtonText}>
                  {currentQuizIndex === quizQuestions.length - 1 ? 'Finish Quiz' : 'Next Question'}
                </Text>
                <Ionicons name="arrow-forward" size={20} color="#000000" />
              </TouchableOpacity>
            </View>
          )}
        </View>

        {/* Explanation Modal */}
        {/* <Modal
          visible={showExplanation}
          transparent
          animationType="fade"
          onRequestClose={() => setShowExplanation(false)}
        >
          <View style={styles.modalOverlay}>
            <View style={styles.explanationModal}>
              <View style={styles.explanationHeader}>
                <View style={styles.explanationIconWrapper}>
                  <Ionicons name="bulb" size={24} color="#98DDE4" />
                </View>
                <Text style={styles.explanationTitle}>Explanation</Text>
                <TouchableOpacity
                  onPress={() => setShowExplanation(false)}
                  hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                  accessibilityRole="button"
                  accessibilityLabel="Close explanation"
                >
                  <Ionicons name="close" size={28} color="#FFFFFF" />
                </TouchableOpacity>
              </View>
              <ScrollView style={styles.explanationContent}>
                <Text style={styles.explanationText}>
                  {currentQuestion?.explanation}
                </Text>
              </ScrollView>
              <TouchableOpacity
                style={styles.explanationCloseButton}
                onPress={() => setShowExplanation(false)}
              >
                <Text style={styles.explanationCloseButtonText}>Got it</Text>
              </TouchableOpacity>
            </View>
          </View>
        </Modal> */}
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {practiceMode === 'menu' && renderMenu()}
      {practiceMode === 'flashcards' && renderFlashcards()}
      {practiceMode === 'quiz' && renderQuiz()}

      {/* Transcription Required Alert */}
      <AlmaAlert
        visible={showTranscriptAlert}
        title="Transcription Required"
        message="You need to transcribe your audio recording before you can use practice features."
        icon="document-text"
        iconColor="#98DDE4"
        onDismiss={() => setShowTranscriptAlert(false)}
      />

      {/* Ad Modal for insufficient credits */}
      <AdModal
        visible={showAdModal}
        onClose={() => setShowAdModal(false)}
        onAdWatched={async () => {
          console.log('Ad watched, refreshing usage and retrying practice generation');
          await refreshUsage();

          // Retry the pending action
          if (pendingPracticeRetry.current) {
            pendingPracticeRetry.current();
            pendingPracticeRetry.current = undefined;
          }

          // Don't close modal automatically - let user use the close button
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  menuContainer: {
    flex: 1,
    padding: 20,
    paddingTop: 28,
    paddingBottom: 28,
  },
  menuTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  menuSubtitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 20,
  },
  menuCard: {
    borderRadius: 20,
    marginBottom: 16,
    marginHorizontal: 6,
    overflow: 'hidden',
  },
  menuCardGradient: {
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  menuCardIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    overflow: 'visible',
    marginRight: 16,
    flexShrink: 0,
  },
  menuCardIcon: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 24,
  },
  menuCardContent: {
    flex: 1,
  },
  iridescentOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 20,
  },
  glossOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 28,
    borderRadius: 20,
  },
  menuCardTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  menuCardDescription: {
    fontSize: 14,
    color: '#666',
    lineHeight: 20,
  },
  generatingContainer: {
    alignItems: 'center',
    marginTop: 40,
  },
  generatingText: {
    fontSize: 14,
    color: '#666',
    marginTop: 12,
  },
  generatingSubtext: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    marginBottom: 16,
  },
  loadingText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 8,
  },
  errorContainer: {
    alignItems: 'center',
    marginTop: 20,
    padding: 16,
    backgroundColor: 'rgba(255, 107, 107, 0.1)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.3)',
  },
  errorText: {
    fontSize: 14,
    color: '#FF6B6B',
    marginTop: 12,
    marginBottom: 16,
    textAlign: 'center',
  },
  flashcardContainer: {
    flex: 1,
    padding: 20,
    paddingBottom: dimensions.tabBarHeight() + 20,
  },
  flashcardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  practiceHeaderPadded: {
    paddingHorizontal: spacing(5),
  },
  flashcardTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  cardCounter: {
    fontSize: 14,
    color: '#666',
  },
  flashcard: {
    flex: 1,
    backgroundColor: '#1a1a1a',
    borderRadius: 28,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#333',
    justifyContent: 'center',
  },
  cardFace: {
    position: 'absolute',
    width: '100%',
    height: '100%',
    padding: 24,
    backfaceVisibility: 'hidden',
    justifyContent: 'center',
  },
  cardFaceBack: {
    position: 'absolute',
  },
  cardContent: {
    flex: 1,
    justifyContent: 'center',
  },
  cardLabel: {
    fontSize: 12,
    color: '#98DDE4',
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginBottom: 16,
  },
  cardText: {
    fontSize: 18,
    lineHeight: 28,
    color: '#FFFFFF',
  },
  flipHint: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
    marginTop: 20,
  },
  flashcardControls: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  navButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#333',
  },
  navButtonDisabled: {
    opacity: 0.5,
  },
  navButtonText: {
    fontSize: 14,
    color: '#FFFFFF',
    marginHorizontal: 6,
  },
  flipButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#98DDE4',
  },
  // Modern Quiz Styles - Compact
  quizMainContainer: {
    flex: 1,
    backgroundColor: '#0a0a0a',
    padding: 20,
    paddingBottom: 0,
  },
  quizCompactHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  quizCompactTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  quizProgressBadge: {
    paddingHorizontal: spacing(8),
    paddingVertical: spacing(3),
    backgroundColor: 'rgba(152, 221, 228, 0.12)',
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
  },
  quizProgressText: {
    fontSize: fontSize(11),
    fontWeight: theme.typography.fontWeight.semibold,
    color: '#98DDE4',
    letterSpacing: 0.3,
  },
  quizContentArea: {
    flex: 1,
  },
  quizContentScrollContainer: {
    paddingTop: spacing(12),
    paddingBottom: spacing(4),
  },
  compactQuestionCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: spacing(16),
    marginBottom: spacing(12),
  },
  compactQuestionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(8),
    marginBottom: spacing(12),
  },
  compactQuestionLabel: {
    fontSize: fontSize(10),
    fontWeight: '700',
    color: '#98DDE4',
    letterSpacing: 0.8,
  },
  compactQuestionText: {
    fontSize: fontSize(17),
    lineHeight: fontSize(17) * 1.4,
    color: '#FFFFFF',
    fontWeight: theme.typography.fontWeight.medium,
  },
  compactOptionsContainer: {
    gap: spacing(9),
  },
  compactOptionButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: spacing(14),
    position: 'relative',
  },
  modernOptionSelected: {
    backgroundColor: 'rgba(152, 221, 228, 0.12)',
    borderColor: 'rgba(152, 221, 228, 0.75)',
    borderWidth: 2,
  },
  modernOptionCorrect: {
    backgroundColor: 'rgba(74, 222, 128, 0.12)',
    borderColor: 'rgba(74, 222, 128, 0.6)',
    borderWidth: 2,
  },
  modernOptionWrong: {
    backgroundColor: 'rgba(248, 113, 113, 0.12)',
    borderColor: 'rgba(248, 113, 113, 0.6)',
    borderWidth: 2,
  },
  optionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(10),
  },
  compactIconWrapper: {
    width: moderateScale(24),
    height: moderateScale(24),
    justifyContent: 'center',
    alignItems: 'center',
  },
  compactOptionRadio: {
    width: moderateScale(20),
    height: moderateScale(20),
    borderRadius: moderateScale(10),
    borderWidth: 2,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modernOptionRadioSelected: {
    borderColor: '#98DDE4',
    borderWidth: 2,
  },
  compactOptionRadioInner: {
    width: moderateScale(10),
    height: moderateScale(10),
    borderRadius: moderateScale(5),
    backgroundColor: '#98DDE4',
  },
  compactOptionText: {
    flex: 1,
    fontSize: fontSize(16),
    color: '#FFFFFF',
    lineHeight: fontSize(16) * 1.4,
    fontWeight: '400',
  },
  modernOptionTextCorrect: {
    color: '#4CAF50',
    fontWeight: theme.typography.fontWeight.semibold,
  },
  modernOptionTextWrong: {
    color: '#FF6B6B',
    fontWeight: theme.typography.fontWeight.semibold,
  },
  compactCorrectBadge: {
    position: 'absolute',
    top: spacing(8),
    right: spacing(8),
    width: moderateScale(20),
    height: moderateScale(20),
    borderRadius: moderateScale(10),
    backgroundColor: 'rgba(74, 222, 128, 0.25)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  quizCompactFooter: {
    paddingTop: spacing(8),
    paddingBottom: dimensions.tabBarHeight() + spacing(4),
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: 'rgba(12, 12, 14, 0.95)',
  },
  modernSubmitButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(10),
    paddingVertical: spacing(14),
    borderRadius: theme.borderRadius.lg,
    backgroundColor: '#A9F3FF',
    shadowColor: '#55E7FF',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.3,
    shadowRadius: 24,
  },
  modernSubmitButtonDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    shadowOpacity: 0,
  },
  modernSubmitButtonText: {
    fontSize: fontSize(16),
    fontWeight: '600',
    color: '#000000',
    letterSpacing: 0.2,
  },
  modernSubmitButtonTextDisabled: {
    color: 'rgba(255, 255, 255, 0.7)',
  },
  submitButtonIcon: {
    marginLeft: spacing(-4),
  },
  modernNextButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(10),
    paddingVertical: spacing(14),
    borderRadius: theme.borderRadius.lg,
    backgroundColor: '#A9F3FF',
    shadowColor: '#55E7FF',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.3,
    shadowRadius: 24,
  },
  modernNextButtonText: {
    fontSize: fontSize(16),
    fontWeight: '600',
    color: '#000000',
    letterSpacing: 0.2,
  },
  answerSubmittedFooter: {
    gap: spacing(10),
  },
  explanationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(8),
    paddingVertical: spacing(12),
    borderRadius: theme.borderRadius.lg,
    backgroundColor: 'rgba(152, 221, 228, 0.12)',
    borderWidth: 1.5,
    borderColor: 'rgba(152, 221, 228, 0.4)',
  },
  explanationButtonText: {
    fontSize: fontSize(14),
    fontWeight: theme.typography.fontWeight.semibold,
    color: '#98DDE4',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: spacing(20),
  },
  explanationModal: {
    backgroundColor: '#1a1a1a',
    borderRadius: 32,
    width: '100%',
    maxWidth: 500,
    maxHeight: '80%',
    borderWidth: 1.5,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    ...theme.shadows.lg,
  },
  explanationHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: spacing(20),
    paddingBottom: spacing(16),
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  explanationIconWrapper: {
    width: moderateScale(40),
    height: moderateScale(40),
    borderRadius: moderateScale(20),
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing(12),
  },
  explanationTitle: {
    flex: 1,
    fontSize: fontSize(18),
    fontWeight: theme.typography.fontWeight.semibold,
    color: '#FFFFFF',
  },
  explanationContent: {
    padding: spacing(20),
    maxHeight: 400,
  },
  explanationText: {
    fontSize: fontSize(16),
    lineHeight: fontSize(16) * 1.6,
    color: theme.colors.text.primary,
  },
  explanationCloseButton: {
    margin: spacing(20),
    marginTop: spacing(16),
    paddingVertical: spacing(14),
    borderRadius: theme.borderRadius.lg,
    backgroundColor: '#A9F3FF',
    alignItems: 'center',
    ...theme.shadows.md,
  },
  explanationCloseButtonText: {
    fontSize: fontSize(16),
    fontWeight: theme.typography.fontWeight.semibold,
    color: '#000000',
  },
  // Results Page Styles
  resultsContentArea: {
    flex: 1,
    paddingTop: spacing(24),
    paddingBottom: spacing(20),
    alignItems: 'center',
  },
  compactResultIconContainer: {
    width: moderateScale(100),
    height: moderateScale(100),
    borderRadius: moderateScale(50),
    backgroundColor: theme.glass.colored.backgroundColor,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: spacing(16),
    borderWidth: 2,
    borderColor: theme.colors.accent,
    ...theme.shadows.lg,
  },
  compactResultTitle: {
    fontSize: fontSize(24),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
    marginBottom: spacing(24),
  },
  scoreDisplayCard: {
    width: '100%',
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 28,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: spacing(20),
    alignItems: 'center',
    marginBottom: spacing(20),
  },
  scoreLabel: {
    fontSize: fontSize(10),
    fontWeight: '700',
    color: '#98DDE4',
    letterSpacing: 1.2,
    marginBottom: spacing(12),
  },
  scoreLarge: {
    fontSize: fontSize(36),
    fontWeight: theme.typography.fontWeight.bold,
    color: '#FFFFFF',
    marginBottom: spacing(4),
  },
  scorePercentage: {
    fontSize: fontSize(20),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.accent,
    marginBottom: spacing(20),
  },
  scoreBarsContainer: {
    width: '100%',
    gap: spacing(12),
  },
  scoreBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(12),
  },
  scoreBarWrapper: {
    flex: 1,
    height: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: theme.borderRadius.md,
    overflow: 'hidden',
  },
  scoreBar: {
    height: '100%',
    borderRadius: theme.borderRadius.md,
  },
  scoreBarWrong: {
    backgroundColor: '#FF6B6B',
  },
  scoreBarCorrect: {
    backgroundColor: '#98DDE4',
  },
  scoreBarLabel: {
    fontSize: fontSize(13),
    fontWeight: theme.typography.fontWeight.medium,
    color: theme.colors.text.secondary,
    minWidth: 80,
  },
  resultsActionsContainer: {
    width: '100%',
    gap: spacing(12),
  },
  compactReviewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(8),
    paddingVertical: spacing(14),
    borderRadius: theme.borderRadius.lg,
    backgroundColor: 'rgba(255, 107, 107, 0.15)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 107, 107, 0.4)',
  },
  compactReviewButtonText: {
    fontSize: fontSize(15),
    fontWeight: theme.typography.fontWeight.semibold,
    color: '#FFFFFF',
  },
  compactRetryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(8),
    paddingVertical: spacing(14),
    borderRadius: theme.borderRadius.lg,
    backgroundColor: '#A9F3FF',
    shadowColor: '#55E7FF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 16,
  },
  compactRetryButtonText: {
    fontSize: fontSize(15),
    fontWeight: theme.typography.fontWeight.semibold,
    color: '#000000',
  },
  retryButton: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: spacing(32),
    paddingVertical: spacing(12),
    borderRadius: theme.borderRadius.lg,
    marginBottom: spacing(12),
    ...theme.shadows.md,
  },
  retryButtonText: {
    fontSize: fontSize(16),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.inverse,
  },
  menuButton: {
    paddingHorizontal: spacing(32),
    paddingVertical: spacing(12),
  },
  menuButtonText: {
    fontSize: fontSize(14),
    color: theme.colors.text.secondary,
  },
  reviewButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.error,
    paddingHorizontal: spacing(32),
    paddingVertical: spacing(12),
    borderRadius: theme.borderRadius.lg,
    marginBottom: spacing(12),
    gap: spacing(8),
    ...theme.shadows.md,
  },
  reviewButtonText: {
    fontSize: fontSize(16),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.inverse,
  },
  reviewModeContainer: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  reviewHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing(20),
    paddingVertical: spacing(16),
    backgroundColor: theme.colors.glass,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.glassBorder,
    ...theme.shadows.sm,
  },
  reviewTitle: {
    fontSize: fontSize(16),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.primary,
  },
  reviewScrollView: {
    flex: 1,
  },
  reviewContentContainer: {
    padding: spacing(20),
    paddingBottom: dimensions.tabBarHeight() + spacing(40),
  },
  reviewCard: {
    backgroundColor: theme.colors.glass,
    borderRadius: 28,
    padding: spacing(20),
    marginBottom: spacing(16),
    borderWidth: 1,
    borderColor: theme.colors.glassBorder,
    ...theme.shadows.sm,
  },
  reviewCardTitle: {
    fontSize: fontSize(14),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.accent,
    marginBottom: spacing(12),
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  reviewQuestionText: {
    fontSize: fontSize(16),
    lineHeight: fontSize(16) * theme.typography.lineHeight.normal,
    color: theme.colors.text.primary,
    marginBottom: spacing(16),
    fontWeight: theme.typography.fontWeight.medium,
  },
  reviewOptionsContainer: {
    gap: spacing(12),
  },
  reviewOption: {
    backgroundColor: theme.glass.dark.backgroundColor,
    borderRadius: 20,
    padding: spacing(16),
    borderWidth: 1,
    borderColor: theme.colors.glassBorder,
  },
  reviewOptionCorrect: {
    borderColor: theme.colors.success,
    backgroundColor: 'rgba(74, 222, 128, 0.1)',
  },
  reviewOptionWrong: {
    borderColor: theme.colors.error,
    backgroundColor: 'rgba(248, 113, 113, 0.1)',
  },
  reviewOptionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(12),
  },
  reviewOptionText: {
    flex: 1,
    fontSize: fontSize(15),
    color: theme.colors.text.primary,
    lineHeight: fontSize(15) * theme.typography.lineHeight.normal,
  },
  reviewOptionTextCorrect: {
    color: theme.colors.success,
    fontWeight: theme.typography.fontWeight.medium,
  },
  reviewOptionTextWrong: {
    color: theme.colors.error,
    fontWeight: theme.typography.fontWeight.medium,
  },
  reviewLabel: {
    fontSize: fontSize(12),
    color: theme.colors.success,
    marginTop: spacing(8),
    fontWeight: theme.typography.fontWeight.semibold,
  },
  reviewLabelWrong: {
    fontSize: fontSize(12),
    color: theme.colors.error,
    marginTop: spacing(8),
    fontWeight: theme.typography.fontWeight.semibold,
  },
  instructions: {
    marginTop: 20,
    padding: 12,
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#333',
  },
  instructionText: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
    lineHeight: 18,
  },
});
