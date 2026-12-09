import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ScrollView,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { spacing, fontSize } from '../utils/responsive';

interface AddContentGuideTooltipProps {
  visible: boolean;
  onDismiss: () => void;
}

export function AddContentGuideTooltip({ visible, onDismiss }: AddContentGuideTooltipProps) {
  const [step, setStep] = useState(0);

  const steps = [
    {
      title: 'Choose Your Content Type',
      icon: 'layers',
      description: 'Pick how you want to add content:',
      details: [
        { icon: 'text', text: 'Text - Paste notes, articles, or any text' },
        { icon: 'mic', text: 'Audio - Record or upload a lecture' },
        { icon: 'document', text: 'Document - Upload PDFs or Word files' },
        { icon: 'link', text: 'Link - Paste a URL to fetch content' },
      ],
      gradient: ['#4A90E2', '#8E44AD'],
    },
    {
      title: 'Add Your Content',
      icon: 'add-circle',
      description: 'Paste, upload, or record your material. Alma will handle the rest!',
      details: [
        { icon: 'checkmark-circle', text: 'Give it a title' },
        { icon: 'checkmark-circle', text: 'Paste or upload your content' },
        { icon: 'checkmark-circle', text: 'Tap "Add Content" when ready' },
      ],
      gradient: ['#E67E22', '#E74C3C'],
    },
    {
      title: 'What You Can Do Next',
      icon: 'play-circle',
      description: 'Once your source is saved, you can generate:',
      details: [
        { icon: 'mic', text: 'Transcribe audio into text' },
        { icon: 'document-text', text: 'Generate smart notes' },
        { icon: 'volume-high', text: 'Create audio podcast' },
        { icon: 'school', text: 'Build practice quizzes' },
      ],
      gradient: ['#16A085', '#2980B9'],
    },
  ];

  const currentStep = steps[step];
  const isLastStep = step === steps.length - 1;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
    >
      <TouchableOpacity
        style={styles.overlay}
        activeOpacity={1}
        onPress={onDismiss}
      >
        <View style={styles.tooltipContainer}>
          <LinearGradient
            colors={currentStep.gradient}
            style={styles.tooltipContent}
          >
            {/* Close button */}
            <TouchableOpacity
              style={styles.closeButton}
              onPress={onDismiss}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="close" size={24} color="#FFFFFF" />
            </TouchableOpacity>

            {/* Icon */}
            <View style={styles.iconContainer}>
              <Ionicons name={currentStep.icon as any} size={40} color="#FFFFFF" />
            </View>

            {/* Title */}
            <Text style={styles.title}>{currentStep.title}</Text>

            {/* Description */}
            <Text style={styles.description}>{currentStep.description}</Text>

            {/* Details List */}
            <View style={styles.detailsList}>
              {currentStep.details.map((detail, index) => (
                <View key={index} style={styles.detailItem}>
                  <Ionicons
                    name={detail.icon as any}
                    size={16}
                    color="rgba(255, 255, 255, 0.8)"
                    style={styles.detailIcon}
                  />
                  <Text style={styles.detailText}>{detail.text}</Text>
                </View>
              ))}
            </View>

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

            {/* Navigation buttons */}
            <View style={styles.actions}>
              {step > 0 && (
                <TouchableOpacity
                  onPress={() => setStep(step - 1)}
                  style={styles.secondaryButton}
                >
                  <Text style={styles.secondaryButtonText}>Back</Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                onPress={isLastStep ? onDismiss : () => setStep(step + 1)}
                style={[styles.primaryButton, step === 0 && !isLastStep && { marginLeft: 'auto' }]}
              >
                <Text style={styles.primaryButtonText}>
                  {isLastStep ? "Let's Go!" : 'Next'}
                </Text>
                {!isLastStep && (
                  <Ionicons
                    name="arrow-forward"
                    size={16}
                    color="#FFFFFF"
                    style={styles.buttonIcon}
                  />
                )}
              </TouchableOpacity>
            </View>
          </LinearGradient>
        </View>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: spacing(24),
  },
  tooltipContainer: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 20,
    overflow: 'hidden',
  },
  tooltipContent: {
    padding: spacing(24),
    alignItems: 'center',
  },
  closeButton: {
    position: 'absolute',
    top: spacing(12),
    right: spacing(12),
    zIndex: 10,
  },
  iconContainer: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing(16),
    marginTop: spacing(8),
  },
  title: {
    fontSize: fontSize(24),
    fontWeight: theme.typography.fontWeight.bold,
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: spacing(12),
  },
  description: {
    fontSize: fontSize(15),
    color: 'rgba(255, 255, 255, 0.9)',
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: spacing(16),
  },
  detailsList: {
    width: '100%',
    gap: spacing(10),
    marginBottom: spacing(20),
  },
  detailItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(10),
    paddingHorizontal: spacing(8),
  },
  detailIcon: {
    marginRight: spacing(4),
  },
  detailText: {
    fontSize: fontSize(14),
    color: 'rgba(255, 255, 255, 0.9)',
    flex: 1,
  },
  progressContainer: {
    flexDirection: 'row',
    gap: spacing(8),
    marginBottom: spacing(20),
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
  actions: {
    flexDirection: 'row',
    gap: spacing(12),
    width: '100%',
    justifyContent: 'flex-end',
  },
  secondaryButton: {
    paddingVertical: spacing(12),
    paddingHorizontal: spacing(20),
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  secondaryButtonText: {
    fontSize: fontSize(14),
    fontWeight: theme.typography.fontWeight.semibold,
    color: '#FFFFFF',
  },
  primaryButton: {
    flexDirection: 'row',
    paddingVertical: spacing(12),
    paddingHorizontal: spacing(20),
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    alignItems: 'center',
    gap: spacing(6),
  },
  primaryButtonText: {
    fontSize: fontSize(14),
    fontWeight: theme.typography.fontWeight.semibold,
    color: '#FFFFFF',
  },
  buttonIcon: {
    marginLeft: spacing(4),
  },
});
