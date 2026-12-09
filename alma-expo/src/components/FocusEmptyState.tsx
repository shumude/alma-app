import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import Animated, {
  FadeInDown,
  FadeInUp,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { theme } from '../styles/theme';
import { spacing, fontSize, moderateScale } from '../utils/responsive';
import { useBottomSpacing } from '../utils/useBottomSpacing';

const { width: screenWidth } = Dimensions.get('window');

interface FocusFeature {
  id: string;
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  description: string;
  color: string;
}

const focusFeatures: FocusFeature[] = [
  {
    id: 'reader',
    icon: 'book-outline',
    title: 'Reader Mode',
    description: 'Speed reading with RSVP and natural text flow',
    color: '#98DDE4',
  },
  {
    id: 'outline',
    icon: 'document-text-outline',
    title: 'Notes Generation',
    description: 'AI-generated notes and summaries from your content',
    color: '#0099FF',
  },
  {
    id: 'ask',
    icon: 'help-circle-outline',
    title: 'Ask Questions',
    description: 'Get instant answers from your content',
    color: '#FFD700',
  },
  {
    id: 'podcast',
    icon: 'mic-outline',
    title: 'Podcast Mode',
    description: 'Transform your content into engaging audio episodes',
    color: '#98DDE4',
  },
];

interface FocusEmptyStateProps {
  onNavigateToLibrary: () => void;
}

export const FocusEmptyState: React.FC<FocusEmptyStateProps> = ({
  onNavigateToLibrary,
}) => {
  const bottomSpacing = useBottomSpacing();

  return (
    <SafeAreaView edges={['top', 'bottom']} style={styles.safeArea}>
      <View style={[styles.container, { paddingBottom: bottomSpacing }]}>
      {/* Header */}
      <Animated.View 
        entering={FadeInDown.delay(100).duration(600)}
        style={styles.header}
      >
        <Text style={styles.title}>Focus</Text>
      </Animated.View>

      {/* Central Icon with Instruction Badge */}
      <Animated.View
        entering={FadeInUp.delay(200).duration(600)}
        style={styles.centerIconContainer}
      >
        <LinearGradient
          colors={['rgba(152, 221, 228, 0.1)', 'rgba(0, 153, 255, 0.1)']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.centerIcon}
        >
          <View style={styles.centerIconGlow} />
          <Ionicons name="locate-outline" size={36} color="#98DDE4" />
        </LinearGradient>
        <View style={styles.instructionBadgeContainer}>
          <BlurView intensity={20} tint="dark" style={styles.instructionBadge}>
            <Ionicons name="information-circle" size={16} color="#98DDE4" />
            <Text style={styles.instructionText}>Choose content from Library first</Text>
          </BlurView>
          <View pointerEvents="none" style={styles.instructionBadgeBorder} />
        </View>
      </Animated.View>

      {/* Feature Grid */}
      <Animated.View 
        entering={FadeInUp.delay(300).duration(600)}
        style={styles.featuresGrid}
      >
        {focusFeatures.map((feature, index) => (
          <Animated.View
            key={feature.id}
            entering={FadeInUp.delay(400 + index * 100).duration(500)}
            style={styles.featureWrapper}
          >
            <View style={styles.featureCardContainer}>
              <BlurView intensity={12} tint="dark" style={styles.featureCardBlur}>
                <LinearGradient
                  colors={['transparent', 'rgba(255, 255, 255, 0.02)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 0, y: 1 }}
                  style={styles.featureCard}
                >
                  <View style={styles.featureIconContainer}>
                    <View style={[styles.featureIcon, { backgroundColor: `${feature.color}20` }]}>
                      <Ionicons name={feature.icon} size={24} color={feature.color} />
                    </View>
                  </View>
                  <Text style={styles.featureTitle}>{feature.title}</Text>
                  <Text style={styles.featureDescription} numberOfLines={3}>{feature.description}</Text>
                </LinearGradient>
              </BlurView>
            </View>
          </Animated.View>
        ))}
      </Animated.View>

      {/* CTA */}
      <Animated.View 
        entering={FadeInUp.delay(800).duration(600)}
        style={styles.ctaContainer}
      >
        <Text style={styles.ctaText}>
          Choose any source from your library to unlock these powerful AI-driven learning features
        </Text>
        <TouchableOpacity
          style={styles.ctaButton}
          onPress={onNavigateToLibrary}
          activeOpacity={0.8}
        >
          <BlurView intensity={30} tint="dark" style={styles.ctaButtonBlur}>
            <LinearGradient
              colors={['rgba(152, 221, 228, 0.9)', 'rgba(0, 153, 255, 0.9)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.ctaGradient}
            >
              <Ionicons name="library-outline" size={20} color="white" />
              <Text style={styles.ctaButtonText}>Browse Library</Text>
            </LinearGradient>
          </BlurView>
        </TouchableOpacity>
      </Animated.View>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: '#000000',
  },
  container: {
    flex: 1,
    padding: spacing(20),
    justifyContent: 'space-between',
    paddingTop: spacing(20),
    backgroundColor: 'transparent',
  },
  header: {
    alignItems: 'center',
    marginBottom: spacing(20),
  },
  instructionBadgeContainer: {
    marginTop: spacing(16),
    borderRadius: 22,
  },
  instructionBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(20, 20, 20, 0.4)',
    paddingHorizontal: spacing(16),
    paddingVertical: spacing(10),
    borderRadius: 22,
    gap: spacing(8),
  },
  instructionBadgeBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  instructionText: {
    fontSize: fontSize(14),
    fontWeight: '600',
    color: '#FFFFFF',
  },
  title: {
    fontSize: fontSize(32),
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: spacing(8),
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: fontSize(16),
    color: theme.colors.text.secondary,
    textAlign: 'center',
  },
  centerIconContainer: {
    alignItems: 'center',
    marginBottom: spacing(16),
  },
  centerIcon: {
    width: moderateScale(80),
    height: moderateScale(80),
    borderRadius: moderateScale(40),
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
    overflow: 'hidden',
  },
  centerIconGlow: {
    position: 'absolute',
    width: moderateScale(100),
    height: moderateScale(100),
    borderRadius: moderateScale(50),
    backgroundColor: '#98DDE4',
    opacity: 0.1,
  },
  featuresGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: spacing(16),
  },
  featureWrapper: {
    width: (screenWidth - spacing(20) * 2 - spacing(12)) / 2,
    marginBottom: spacing(12),
  },
  featureCardContainer: {
    width: '100%',
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    elevation: 2,
  },
  featureCardBlur: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  featureCard: {
    padding: spacing(10),
    width: '100%',
    alignItems: 'center',
    height: moderateScale(128),
    backgroundColor: 'rgba(20, 20, 20, 0.25)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  featureIconContainer: {
    alignItems: 'center',
    alignSelf: 'center',
    marginBottom: spacing(6),
  },
  featureIcon: {
    width: moderateScale(40),
    height: moderateScale(40),
    borderRadius: moderateScale(20),
    justifyContent: 'center',
    alignItems: 'center',
    alignSelf: 'center',
  },
  featureTitle: {
    fontSize: fontSize(13),
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: spacing(6),
  },
  featureDescription: {
    fontSize: fontSize(11),
    color: 'rgba(255, 255, 255, 0.65)',
    textAlign: 'center',
    lineHeight: fontSize(11) * 1.3,
  },
  ctaContainer: {
    alignItems: 'center',
    marginTop: 'auto',
  },
  ctaText: {
    fontSize: fontSize(13),
    color: 'rgba(255, 255, 255, 0.6)',
    textAlign: 'center',
    marginBottom: spacing(16),
    lineHeight: fontSize(13) * 1.4,
  },
  ctaButton: {
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 10,
  },
  ctaButtonBlur: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  ctaGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing(14),
    paddingHorizontal: spacing(24),
    gap: spacing(8),
    borderRadius: 14,
  },
  ctaButtonText: {
    fontSize: fontSize(16),
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
});
