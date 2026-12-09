import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  SafeAreaView,
  Image,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { spacing, fontSize } from '../utils/responsive';
import { WelcomeScreenProps } from '../types/navigation';

// Gradient color palettes for feature cards (same as Continue Learning)
const GRADIENT_PALETTES = [
  ['#4A90E2', '#8E44AD'], // Blue to Purple
  ['#E67E22', '#E74C3C'], // Orange to Red
  ['#16A085', '#2980B9'], // Teal to Blue
  ['#8E44AD', '#E74C3C'], // Purple to Red
  ['#F39C12', '#E74C3C'], // Amber to Red
  ['#27AE60', '#16A085'], // Green to Teal
];

// Helper to convert hex to rgba
const hexToRgba = (hex: string, alpha: number) => {
  const normalized = hex.replace('#', '');
  const bigint = parseInt(normalized.length === 3
    ? normalized.split('').map(c => c + c).join('')
    : normalized, 16);
  const r = (bigint >> 16) & 255;
  const g = (bigint >> 8) & 255;
  const b = bigint & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

// Helper to get gradient for feature index
const getFeatureGradient = (index: number) => {
  return GRADIENT_PALETTES[index % GRADIENT_PALETTES.length];
};

interface FeatureItem {
  icon: string;
  title: string;
  description: string;
}

const FEATURES: FeatureItem[] = [
  {
    icon: 'mic',
    title: 'Audio & Lectures',
    description: 'Capture lectures, podcasts, and audio. We transcribe and create notes automatically.',
  },
  {
    icon: 'document',
    title: 'Smart Notes',
    description: 'Upload PDFs, documents, or paste text. Get instant notes and study materials.',
  },
  {
    icon: 'play',
    title: 'Podcast Generation',
    description: 'Turn your materials into engaging podcasts. Perfect for learning on the go.',
  },
  {
    icon: 'checkmark-circle',
    title: 'Practice & Quizzes',
    description: 'Auto-generated practice questions and flashcards to test your knowledge.',
  },
  {
    icon: 'chatbubbles',
    title: 'Ask Questions',
    description: 'Ask anything about your materials. Alma will answer with context.',
  },
];

export default function WelcomeOnboardingScreen({ navigation }: WelcomeScreenProps) {
  const [scrolled, setScrolled] = useState(false);
  const [gradientRotation, setGradientRotation] = useState(0);

  // Smooth gradient animation
  useEffect(() => {
    const interval = setInterval(() => {
      setGradientRotation(prev => (prev + 2) % 360);
    }, 30); // ~33fps

    return () => clearInterval(interval);
  }, []);

  const handleGetStarted = () => {
    // Navigate to Auth stack - use any to bypass type checking for nested navigation
    (navigation.navigate as any)('Auth', { screen: 'EmailInput' });
  };

  return (
    <LinearGradient
      colors={[theme.colors.background, theme.colors.backgroundLight]}
      style={styles.container}
    >
      <SafeAreaView style={styles.safeArea}>
        <ScrollView
          style={styles.scrollView}
          onScroll={(event) => {
            setScrolled(event.nativeEvent.contentOffset.y > 0);
          }}
          scrollEventThrottle={16}
        >
          {/* Header */}
          <View style={styles.headerSection}>
            <Image
              source={require('../../assets/alma-logo-transparent.png')}
              style={styles.logo}
              resizeMode="contain"
            />
            <Text style={styles.welcomeTitle}>Welcome to Alma</Text>
            <Text style={styles.welcomeSubtitle}>
              Your AI-powered learning companion
            </Text>
          </View>

          {/* Quick intro */}
          <View style={styles.introSection}>
            <Text style={styles.introText}>
              Transform your study materials into interactive learning experiences.
              Lectures, books, articles.{'\n'}Alma makes it all easier to learn.
            </Text>
          </View>

          {/* Features Grid */}
          <View style={styles.featuresSection}>
            <Text style={styles.sectionTitle}>What You Can Do</Text>
            <View style={styles.featuresGrid}>
              {FEATURES.map((feature, index) => {
                const [gradStart, gradEnd] = getFeatureGradient(index);
                return (
                  <View
                    key={index}
                    style={[
                      styles.featureCard,
                      {
                        shadowColor: gradStart,
                        shadowOpacity: 0.6,
                        shadowRadius: 16,
                        shadowOffset: { width: 0, height: 0 },
                        elevation: 12,
                      },
                    ]}
                  >
                    <LinearGradient
                      colors={['rgba(255, 255, 255, 0.02)', 'rgba(0, 0, 0, 0.04)']}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 0, y: 1 }}
                      style={styles.featureCardContent}
                    >
                      <View style={styles.featureHeader}>
                        <View
                          style={[
                            styles.featureIconBubble,
                            {
                              shadowColor: gradStart,
                              shadowOpacity: 0.5,
                              shadowRadius: 8,
                              elevation: 6,
                            },
                          ]}
                        >
                          <LinearGradient
                            colors={[gradStart, gradEnd]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={styles.featureIconGradient}
                          >
                            <Ionicons
                              name={feature.icon as any}
                              size={24}
                              color="#FFFFFF"
                            />
                          </LinearGradient>
                        </View>
                        <Text style={styles.featureTitle}>{feature.title}</Text>
                      </View>
                      <Text style={styles.featureDescription}>
                        {feature.description}
                      </Text>

                      {/* Gradient overlay (iridescent effect without gloss) */}
                      <LinearGradient
                        pointerEvents="none"
                        colors={[
                          hexToRgba(gradStart, 0.08),
                          hexToRgba(gradEnd, 0.08),
                        ]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={styles.featureOverlay}
                      />
                    </LinearGradient>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Benefits section */}
          <View style={styles.benefitsSection}>
            <Text style={styles.sectionTitle}>Why You'll Love Alma</Text>
            <View style={styles.benefitsContainer}>
              <View style={styles.benefitCard}>
                <View
                  style={[
                    styles.benefitIconBubble,
                    {
                      shadowColor: '#4A90E2',
                      shadowOpacity: 0.5,
                      shadowRadius: 8,
                      elevation: 6,
                    },
                  ]}
                >
                  <LinearGradient
                    colors={['#4A90E2', '#7DC2C7', '#8B7EC8']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.benefitIconGradient}
                  >
                    <Ionicons name="time" size={28} color="#FFFFFF" />
                  </LinearGradient>
                </View>
                <Text style={styles.benefitTitle}>Save Time</Text>
                <Text style={styles.benefitDescription}>
                  Skip hours of note-taking with instant AI-generated materials
                </Text>
              </View>
              <View style={styles.benefitCard}>
                <View
                  style={[
                    styles.benefitIconBubble,
                    {
                      shadowColor: '#6B73E8',
                      shadowOpacity: 0.5,
                      shadowRadius: 8,
                      elevation: 6,
                    },
                  ]}
                >
                  <LinearGradient
                    colors={['#6B73E8', '#4A90E2', '#7DC2C7']}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.benefitIconGradient}
                  >
                    <Ionicons name="bulb" size={28} color="#FFFFFF" />
                  </LinearGradient>
                </View>
                <Text style={styles.benefitTitle}>Learn Smarter</Text>
                <Text style={styles.benefitDescription}>
                  Study anywhere with audio podcasts and interactive practice
                </Text>
              </View>
            </View>
          </View>

          {/* Closing CTA */}
          <View style={styles.closingSection}>
            <Text style={styles.closingText}>
              Ready to transform the way you learn?
            </Text>
          </View>
        </ScrollView>

        {/* Get Started Button - Sticky */}
        <View style={styles.buttonContainer}>
          <TouchableOpacity
            onPress={handleGetStarted}
            activeOpacity={0.85}
            style={styles.buttonWrapper}
          >
            <LinearGradient
              colors={['#9B7EDE', '#0EA5E9', '#9B7EDE']}
              start={{
                x: 0 + 0.3 * Math.sin(gradientRotation * Math.PI / 180),
                y: 0 + 0.3 * Math.cos(gradientRotation * Math.PI / 180)
              }}
              end={{
                x: 1 - 0.3 * Math.sin(gradientRotation * Math.PI / 180),
                y: 1 - 0.3 * Math.cos(gradientRotation * Math.PI / 180)
              }}
              style={styles.buttonGradient}
            >
              <View style={styles.buttonContent}>
                <Text style={styles.buttonText}>Get Started</Text>
                <Ionicons
                  name="arrow-forward"
                  size={18}
                  color="#FFFFFF"
                  style={styles.buttonIcon}
                />
              </View>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </SafeAreaView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  safeArea: {
    flex: 1,
  },
  scrollView: {
    flex: 1,
    paddingHorizontal: spacing(24),
  },
  headerSection: {
    alignItems: 'center',
    marginTop: spacing(40),
    marginBottom: spacing(32),
  },
  logo: {
    width: 100,
    height: 100,
    marginBottom: spacing(16),
  },
  welcomeTitle: {
    fontSize: fontSize(36),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
    textAlign: 'center',
    marginBottom: spacing(8),
  },
  welcomeSubtitle: {
    fontSize: fontSize(17),
    color: theme.colors.text.secondary,
    textAlign: 'center',
  },
  introSection: {
    marginBottom: spacing(36),
    paddingHorizontal: spacing(8),
  },
  introText: {
    fontSize: fontSize(16),
    color: theme.colors.text.secondary,
    lineHeight: 24,
    textAlign: 'center',
  },
  featuresSection: {
    marginBottom: spacing(36),
  },
  sectionTitle: {
    fontSize: fontSize(24),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
    marginBottom: spacing(20),
  },
  featuresGrid: {
    gap: spacing(12),
  },
  featureCard: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  featureCardContent: {
    borderRadius: 14,
    padding: spacing(16),
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
  },
  featureOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 14,
  },
  featureHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: spacing(8),
    gap: spacing(12),
  },
  featureIconBubble: {
    width: 44,
    height: 44,
    borderRadius: 22,
    overflow: 'hidden',
  },
  featureIconGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 22,
  },
  featureTitle: {
    fontSize: fontSize(17),
    fontWeight: theme.typography.fontWeight.bold,
    color: '#FFFFFF',
    flex: 1,
  },
  featureDescription: {
    fontSize: fontSize(14),
    color: 'rgba(255, 255, 255, 0.75)',
    lineHeight: 20,
    marginLeft: spacing(56),
  },
  benefitsSection: {
    marginBottom: spacing(36),
  },
  benefitsContainer: {
    gap: spacing(16),
  },
  benefitCard: {
    alignItems: 'center',
    backgroundColor: `${theme.colors.accent}05`,
    borderRadius: 16,
    padding: spacing(20),
  },
  benefitIconBubble: {
    width: 60,
    height: 60,
    borderRadius: 30,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing(12),
  },
  benefitIconGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 30,
  },
  benefitTitle: {
    fontSize: fontSize(18),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.text.primary,
    marginBottom: spacing(6),
  },
  benefitDescription: {
    fontSize: fontSize(14),
    color: theme.colors.text.secondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  closingSection: {
    marginBottom: spacing(32),
    alignItems: 'center',
    paddingHorizontal: spacing(8),
  },
  closingText: {
    fontSize: fontSize(20),
    fontWeight: theme.typography.fontWeight.bold,
    color: theme.colors.accent,
    textAlign: 'center',
  },
  buttonContainer: {
    paddingHorizontal: spacing(20),
    paddingVertical: spacing(16),
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
  },
  buttonWrapper: {
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 12,
  },
  buttonGradient: {
    paddingVertical: spacing(16),
    paddingHorizontal: spacing(24),
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 16,
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(8),
  },
  buttonText: {
    fontSize: fontSize(18),
    fontWeight: theme.typography.fontWeight.bold,
    color: '#FFFFFF',
  },
  buttonIcon: {
    marginLeft: spacing(4),
  },
});
