import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { spacing, fontSize } from '../utils/responsive';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { onboardingService } from '../services/onboardingService';

interface FocusGuideTooltipProps {
  visible: boolean;
  onDismiss: () => void;
  onNavigate?: (tab: 'reader' | 'study' | 'practice') => void;
  onNavigateToLibrary?: () => void;
  onNavigateToCapture?: () => void;
}

export function FocusGuideTooltip({ visible, onDismiss, onNavigate, onNavigateToLibrary, onNavigateToCapture }: FocusGuideTooltipProps) {
  const [step, setStep] = useState(0);

  const handleDismiss = async () => {
    // Mark focus guide as completed when dismissed (skip button)
    await onboardingService.markFocusGuideCompleted();
    onDismiss();
  };

  const steps = [
    {
      title: 'Read Tab',
      icon: 'book',
      description: 'You\'re in the Read tab. Use buttons like Ask, Speed Read, and Listen to interact with your content.',
      action: 'Go to Study',
      gradient: ['#4A90E2', '#8E44AD'],
      position: 'top', // Show at top for Read tab
      nextTab: 'study' as const,
    },
    {
      title: 'Study Tab',
      icon: 'pencil',
      description: 'You\'re in the Study tab. Create notes, annotations, and generate podcasts to organize your learning.',
      action: 'Go to Practice',
      gradient: ['#E67E22', '#E74C3C'],
      position: 'bottom', // Show at bottom for Study tab
      nextTab: 'practice' as const,
    },
    {
      title: 'Practice Tab',
      icon: 'school',
      description: 'Test your knowledge with Flashcards and Quizzes. Practice makes perfect!',
      action: 'Go to Library',
      gradient: ['#9B59B6', '#E91E63'],
      position: 'bottom',
      navigateToLibrary: true,
    },
    {
      title: 'Library',
      icon: 'library',
      description: 'View all your sources organized by groups. Create groups to keep your content organized and find things easily.',
      action: 'Go to Capture',
      gradient: ['#16A085', '#2980B9'],
      position: 'top',
      navigateToCapture: true,
    },
    {
      title: 'Capture',
      icon: 'mic',
      description: 'Record meetings and lectures to add to your library.',
      action: 'Next',
      gradient: ['#E74C3C', '#E67E22'],
      position: 'top',
      transparent: true,
    },
    {
      title: 'Ready to Start?',
      icon: 'checkmark-circle',
      description: 'You\'ve learned the basics! Review, Study, and Practice your content. Organize with Groups in your Library. Capture meetings and lectures. Manage your account in Settings. Now you\'re ready to start learning!',
      action: 'Start Learning',
      gradient: ['#8E44AD', '#4A90E2'],
      position: 'top',
    },
  ];

  const currentStep = steps[step];
  const isLastStep = step === steps.length - 1;

  const handleNext = async () => {
    if (isLastStep) {
      // Mark focus guide as completed before dismissing
      await onboardingService.markFocusGuideCompleted();
      onDismiss();
    } else {
      const nextTab = currentStep.nextTab;
      if (nextTab && onNavigate) {
        onNavigate(nextTab);
      }
      if (currentStep.navigateToLibrary && onNavigateToLibrary) {
        onNavigateToLibrary();
      }
      if (currentStep.navigateToCapture && onNavigateToCapture) {
        onNavigateToCapture();
      }
      setStep(step + 1);
    }
  };

  if (!visible) return null;

  const isBottomPosition = currentStep.position === 'bottom';

  return (
    <Animated.View
      style={[
        styles.overlay,
        isBottomPosition ? styles.overlayBottom : styles.overlayTop,
      ]}
      entering={FadeInDown.duration(400)}
      exiting={FadeOutUp.duration(300)}
      pointerEvents="box-none"
    >
      <View style={[styles.tooltipContainer, currentStep.transparent && styles.tooltipContainerTransparent]} pointerEvents="auto">
        <LinearGradient
          colors={currentStep.gradient}
          style={[styles.tooltipContent, currentStep.transparent && styles.tooltipContentTransparent]}
        >
          {/* Close button */}
          <TouchableOpacity
            style={styles.closeButton}
            onPress={handleDismiss}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </TouchableOpacity>

          <View style={styles.iconContainer}>
            <Ionicons name={currentStep.icon as any} size={32} color="#FFFFFF" />
          </View>

          <Text style={styles.title}>{currentStep.title}</Text>
          <Text style={styles.description}>{currentStep.description}</Text>

          {/* Progress dots */}
          <View style={styles.progressContainer}>
            {steps.map((_, index) => (
              <View
                key={index}
                style={[
                  styles.progressDot,
                  index === step && styles.progressDotActive,
                ]}
              />
            ))}
          </View>

          {/* Action button */}
          <TouchableOpacity
            onPress={handleNext}
            style={styles.actionButton}
            activeOpacity={0.8}
          >
            <Text style={styles.actionButtonText}>{currentStep.action}</Text>
            {!isLastStep && (
              <Ionicons name="arrow-forward" size={18} color="#FFFFFF" />
            )}
          </TouchableOpacity>
        </LinearGradient>
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    paddingHorizontal: spacing(20),
    zIndex: 1000,
  },
  overlayTop: {
    top: 0,
    paddingTop: spacing(60),
  },
  overlayBottom: {
    bottom: 0,
    paddingBottom: spacing(120), // Above the tab bar
  },
  tooltipContainer: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 20,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.5,
    shadowRadius: 12,
    elevation: 10,
  },
  tooltipContent: {
    padding: spacing(24),
    alignItems: 'center',
    position: 'relative',
  },
  closeButton: {
    position: 'absolute',
    top: spacing(12),
    right: spacing(12),
    zIndex: 10,
  },
  iconContainer: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing(16),
    marginTop: spacing(4),
  },
  title: {
    fontSize: fontSize(22),
    fontWeight: theme.typography.fontWeight.bold,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: spacing(10),
  },
  description: {
    fontSize: fontSize(15),
    color: 'rgba(255, 255, 255, 0.95)',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: spacing(20),
    paddingHorizontal: spacing(4),
  },
  progressContainer: {
    flexDirection: 'row',
    gap: spacing(8),
    marginBottom: spacing(18),
  },
  progressDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
  },
  progressDotActive: {
    backgroundColor: '#FFFFFF',
    width: 24,
  },
  actionButton: {
    width: '100%',
    flexDirection: 'row',
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    borderRadius: 14,
    paddingVertical: spacing(16),
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.4)',
    gap: spacing(8),
  },
  actionButtonText: {
    fontSize: fontSize(17),
    fontWeight: theme.typography.fontWeight.bold,
    color: '#FFFFFF',
  },
  tooltipContainerTransparent: {
    maxWidth: 300,
  },
  tooltipContentTransparent: {
    padding: spacing(16),
    opacity: 0.95,
  },
});
