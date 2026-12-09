import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Dimensions,
  Animated,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { spacing, fontSize } from '../utils/responsive';

const { width } = Dimensions.get('window');

interface WelcomeGuideModalProps {
  visible: boolean;
  onComplete: () => void;
  onSkip?: () => void;
}

export function WelcomeGuideModal({ visible, onComplete, onSkip }: WelcomeGuideModalProps) {
  const [currentStep, setCurrentStep] = useState(0);
  const fadeAnim = React.useRef(new Animated.Value(0)).current;
  const scaleAnim = React.useRef(new Animated.Value(0.8)).current;

  useEffect(() => {
    console.log('🎯 [WelcomeGuideModal] visible:', visible);
  }, [visible]);

  useEffect(() => {
    // Animate in when step changes
    fadeAnim.setValue(0);
    scaleAnim.setValue(0.8);

    Animated.parallel([
      Animated.timing(fadeAnim, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnim, {
        toValue: 1,
        duration: 400,
        useNativeDriver: true,
      }),
    ]).start();
  }, [currentStep, fadeAnim, scaleAnim]);

  const steps = [
    {
      icon: 'flash',
      title: 'How Alma Works',
      description: '1. Add Content: Upload files or record audio.\n2. Get Notes: Alma transcribes and generates notes.\n3. Learn Faster: Create podcasts and quizzes.',
      gradient: ['#4A90E2', '#8E44AD'],
    },
    {
      icon: 'diamond',
      title: 'Credits',
      description: 'Each feature costs credits. Earn more by watching ads or upgrading to Plus.',
      gradient: ['#E67E22', '#E74C3C'],
    },
    {
      icon: 'add-circle',
      title: "Let's Get Started",
      description: "Add your first source to begin learning. You can upload lectures, PDFs, or paste text.",
      gradient: ['#16A085', '#2980B9'],
    },
  ];

  const handleNext = () => {
    if (currentStep < steps.length - 1) {
      setCurrentStep(currentStep + 1);
    } else {
      onComplete();
    }
  };

  const handleBack = () => {
    if (currentStep > 0) {
      setCurrentStep(currentStep - 1);
    }
  };

  const handleSkip = () => {
    if (onSkip) {
      onSkip();
    } else {
      onComplete();
    }
  };

  const step = steps[currentStep];

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <View style={styles.modalContainer}>
          <LinearGradient
            colors={[theme.colors.background, theme.colors.backgroundLight]}
            style={styles.modalContent}
          >
            {/* Progress dots */}
            <View style={styles.progressContainer}>
              {steps.map((_, index) => (
                <View
                  key={index}
                  style={[
                    styles.progressDot,
                    index === currentStep && styles.progressDotActive,
                  ]}
                />
              ))}
            </View>

            {/* Icon */}
            <Animated.View
              style={[
                styles.iconContainer,
                {
                  opacity: fadeAnim,
                  transform: [{ scale: scaleAnim }],
                },
              ]}
            >
              <LinearGradient
                colors={step.gradient}
                style={styles.iconGradient}
              >
                <Ionicons name={step.icon as any} size={48} color="#FFFFFF" />
              </LinearGradient>
            </Animated.View>

            {/* Content */}
            <Animated.Text
              style={[
                styles.title,
                {
                  opacity: fadeAnim,
                },
              ]}
            >
              {step.title}
            </Animated.Text>
            <Animated.Text
              style={[
                styles.description,
                {
                  opacity: fadeAnim,
                },
              ]}
              numberOfLines={0}
            >
              {step.description}
            </Animated.Text>

            {/* Actions */}
            <View style={styles.actions}>
              {currentStep > 0 ? (
                <TouchableOpacity onPress={handleBack} style={styles.backButton}>
                  <Ionicons
                    name="arrow-back"
                    size={18}
                    color={theme.colors.text.secondary}
                  />
                  <Text style={styles.backText}>Back</Text>
                </TouchableOpacity>
              ) : (
                currentStep < steps.length - 1 && (
                  <TouchableOpacity onPress={handleSkip} style={styles.skipButton}>
                    <Text style={styles.skipText}>Skip</Text>
                  </TouchableOpacity>
                )
              )}

              <TouchableOpacity
                onPress={handleNext}
                activeOpacity={0.85}
                style={styles.nextButtonWrapper}
              >
                <LinearGradient
                  colors={step.gradient}
                  style={styles.nextButton}
                >
                  <Text style={styles.nextButtonText}>
                    {currentStep === steps.length - 1 ? "Let's Go" : 'Next'}
                  </Text>
                  <Ionicons
                    name="arrow-forward"
                    size={18}
                    color="#FFFFFF"
                    style={styles.buttonIcon}
                  />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing(24),
  },
  modalContainer: {
    width: '100%',
    maxWidth: 400,
    borderRadius: 24,
    overflow: 'hidden',
  },
  modalContent: {
    padding: spacing(24),
    paddingBottom: spacing(28),
    alignItems: 'center',
  },
  progressContainer: {
    flexDirection: 'row',
    gap: spacing(8),
    marginBottom: spacing(32),
  },
  progressDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
  },
  progressDotActive: {
    backgroundColor: theme.colors.accent,
    width: 24,
  },
  iconContainer: {
    width: 96,
    height: 96,
    borderRadius: 48,
    overflow: 'hidden',
    marginBottom: spacing(24),
  },
  iconGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: {
    fontSize: fontSize(24),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
    textAlign: 'center',
    marginBottom: spacing(12),
  },
  description: {
    fontSize: fontSize(15),
    color: theme.colors.text.secondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: spacing(28),
  },
  actions: {
    flexDirection: 'row',
    gap: spacing(12),
    width: '100%',
    marginBottom: spacing(4),
  },
  backButton: {
    flex: 1,
    paddingVertical: spacing(16),
    paddingHorizontal: spacing(8),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
    flexDirection: 'row',
    gap: spacing(6),
  },
  backText: {
    fontSize: fontSize(15),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.secondary,
  },
  skipButton: {
    flex: 1,
    paddingVertical: spacing(16),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  skipText: {
    fontSize: fontSize(16),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.secondary,
  },
  nextButtonWrapper: {
    flex: 1,
    borderRadius: 16,
    overflow: 'hidden',
  },
  nextButton: {
    flexDirection: 'row',
    paddingVertical: spacing(16),
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(8),
  },
  nextButtonText: {
    fontSize: fontSize(16),
    fontWeight: theme.typography.fontWeight.bold,
    color: '#FFFFFF',
  },
  buttonIcon: {
    marginLeft: spacing(4),
  },
});