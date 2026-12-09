import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet, ViewStyle, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import { Swipeable } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { theme } from '../../styles/theme';
import { dimensions, spacing, fontSize, moderateScale } from '../../utils/responsive';

interface HeroCardProps {
  image?: string;
  title: string;
  subtitle?: string;
  badge?: string;
  rating?: number;
  onPress?: () => void;
  onDelete?: () => void;
  style?: ViewStyle;
  size?: 'small' | 'medium' | 'large';
}

export const HeroCard: React.FC<HeroCardProps> = ({
  image,
  title,
  subtitle,
  badge,
  rating,
  onPress,
  onDelete,
  style,
  size = 'medium',
}) => {
  const cardHeight = size === 'large' ? dimensions.heroCardHeight() : 
                     size === 'medium' ? dimensions.heroCardHeight() * 0.75 : 
                     dimensions.heroCardHeight() * 0.5;
  
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    scale.value = withSpring(0.98, { damping: 15, stiffness: 150 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 15, stiffness: 150 });
  };

  const renderDeleteAction = () => (
    <View style={styles.deleteAction}>
      <TouchableOpacity
        style={styles.deleteButton}
        onPress={() => {
          Alert.alert(
            'Delete Source',
            'Are you sure you want to delete this source?',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: onDelete }
            ]
          );
        }}
      >
        <Ionicons name="trash" size={24} color="white" />
      </TouchableOpacity>
    </View>
  );

  const heroCardContent = (
    <TouchableOpacity
      style={[styles.heroCard, { height: cardHeight }]}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      activeOpacity={1}
    >
        {image ? (
          <Image source={{ uri: image }} style={styles.heroImage} />
        ) : (
          <LinearGradient
            colors={theme.gradients.primary}
            style={[styles.heroImage, styles.placeholderImage]}
          >
            <Ionicons name="document-text" size={moderateScale(48)} color={theme.colors.text.primary} />
          </LinearGradient>
        )}
        
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.8)']}
          style={styles.heroGradient}
        />
      
      <View style={styles.heroContent}>
        {badge && (
          <View style={styles.heroBadge}>
            <Text style={styles.heroBadgeText}>{badge}</Text>
          </View>
        )}
        
        <View style={styles.heroTextContainer}>
          <Text style={styles.heroTitle} numberOfLines={2}>
            {title}
          </Text>
          
          {subtitle && (
            <Text style={styles.heroSubtitle} numberOfLines={1}>
              {subtitle}
            </Text>
          )}
          
          {rating && (
            <View style={styles.heroRating}>
              <Ionicons name="star" size={fontSize(14)} color="#FFD700" />
              <Text style={styles.heroRatingText}>{rating.toFixed(1)}</Text>
            </View>
          )}
        </View>
      </View>
    </TouchableOpacity>
  );

  return (
    <Animated.View style={[animatedStyle, style]}>
      {onDelete ? (
        <Swipeable
          renderRightActions={renderDeleteAction}
          rightThreshold={40}
        >
          {heroCardContent}
        </Swipeable>
      ) : (
        heroCardContent
      )}
    </Animated.View>
  );
};

interface CompactCardProps {
  title: string;
  subtitle?: string;
  icon?: string;
  rightText?: string;
  onPress?: () => void;
  onDelete?: () => void;
  style?: ViewStyle;
}

export const CompactCard: React.FC<CompactCardProps> = ({
  title,
  subtitle,
  icon = 'document',
  rightText,
  onPress,
  onDelete,
  style,
}) => {
  const scale = useSharedValue(1);
  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    scale.value = withSpring(0.98, { damping: 15, stiffness: 150 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 15, stiffness: 150 });
  };

  const renderDeleteAction = () => (
    <View style={styles.deleteAction}>
      <TouchableOpacity
        style={styles.deleteButton}
        onPress={() => {
          Alert.alert(
            'Delete Source',
            'Are you sure you want to delete this source?',
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: onDelete }
            ]
          );
        }}
      >
        <Ionicons name="trash" size={24} color="white" />
      </TouchableOpacity>
    </View>
  );

  const cardContent = (
    <TouchableOpacity
      style={[styles.compactCard]}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      activeOpacity={1}
    >
      <LinearGradient
        colors={[theme.colors.accent + '20', theme.colors.accent + '10']}
        style={styles.compactIcon}
      >
        <Ionicons name={icon as any} size={fontSize(24)} color={theme.colors.accent} />
      </LinearGradient>
    
    <View style={styles.compactContent}>
      <Text style={styles.compactTitle} numberOfLines={1}>
        {title}
      </Text>
      {subtitle && (
        <Text style={styles.compactSubtitle} numberOfLines={1}>
          {subtitle}
        </Text>
      )}
    </View>
    
    {rightText && (
      <Text style={styles.compactRightText}>{rightText}</Text>
    )}
    
      <Ionicons name="chevron-forward" size={fontSize(20)} color={theme.colors.text.tertiary} />
    </TouchableOpacity>
  );

  return (
    <Animated.View style={[animatedStyle, style]}>
      {onDelete ? (
        <Swipeable
          renderRightActions={renderDeleteAction}
          rightThreshold={40}
        >
          {cardContent}
        </Swipeable>
      ) : (
        cardContent
      )}
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  // Hero Card Styles
  heroCard: {
    borderRadius: theme.borderRadius.xl,
    overflow: 'hidden',
    marginHorizontal: spacing(8),
    marginVertical: spacing(8),
    backgroundColor: theme.colors.surface,
    borderWidth: 1,
    borderColor: theme.colors.glassBorder,
    ...theme.shadows.lg,
  },
  heroImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  placeholderImage: {
    justifyContent: 'center',
    alignItems: 'center',
  },
  heroGradient: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '60%',
  },
  heroContent: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: spacing(16),
  },
  heroBadge: {
    backgroundColor: theme.colors.accent,
    paddingHorizontal: spacing(12),
    paddingVertical: spacing(4),
    borderRadius: theme.borderRadius.full,
    alignSelf: 'flex-start',
    marginBottom: spacing(8),
  },
  heroBadgeText: {
    color: theme.colors.text.inverse,
    fontSize: fontSize(11),
    fontWeight: theme.typography.fontWeight.semibold,
  },
  heroTextContainer: {
    gap: spacing(4),
  },
  heroTitle: {
    color: theme.colors.text.inverse,
    fontSize: fontSize(22),
    fontWeight: theme.typography.fontWeight.bold,
    lineHeight: fontSize(22) * theme.typography.lineHeight.tight,
  },
  heroSubtitle: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: fontSize(14),
  },
  heroRating: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(4),
    marginTop: spacing(4),
  },
  heroRatingText: {
    color: theme.colors.text.inverse,
    fontSize: fontSize(14),
    fontWeight: theme.typography.fontWeight.medium,
  },
  
  // Compact Card Styles
  compactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.lg,
    padding: spacing(16),
    marginHorizontal: spacing(16),
    marginVertical: spacing(8),
    minHeight: dimensions.compactCardHeight(),
    borderWidth: 1,
    borderColor: theme.colors.glassBorder,
    ...theme.shadows.sm,
  },
  compactIcon: {
    width: moderateScale(44),
    height: moderateScale(44),
    borderRadius: theme.borderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: spacing(12),
    overflow: 'hidden',
  },
  compactContent: {
    flex: 1,
    gap: spacing(4),
  },
  compactTitle: {
    fontSize: fontSize(16),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.primary,
  },
  compactSubtitle: {
    fontSize: fontSize(14),
    color: theme.colors.text.secondary,
  },
  compactRightText: {
    fontSize: fontSize(14),
    color: theme.colors.text.secondary,
    marginRight: spacing(8),
  },
  
  // Delete Action Styles
  deleteAction: {
    width: 80,
    backgroundColor: '#ff4444',
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: spacing(8),
    marginRight: spacing(16),
    borderRadius: theme.borderRadius.md,
  },
  deleteButton: {
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    height: '100%',
  },
});