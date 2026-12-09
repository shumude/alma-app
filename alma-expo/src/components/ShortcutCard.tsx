import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions, ViewStyle, TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';

const { width } = Dimensions.get('window');
const CARD_WIDTH = (width - 48) / 2; // 2 columns with padding

type ShortcutCardSize = 'default' | 'compact';

interface ShortcutCardProps {
  icon: string;
  title: string;
  onPress: () => void;
  size?: ShortcutCardSize;
}

const CARD_GRADIENTS: Record<string, [string, string]> = {
  add: ['rgba(152, 221, 228, 0.16)', 'rgba(10, 110, 180, 0.08)'],
  'document-text': ['rgba(255, 255, 255, 0.12)', 'rgba(90, 90, 90, 0.05)'],
  link: ['rgba(110, 190, 255, 0.14)', 'rgba(36, 64, 120, 0.08)'],
  'cloud-upload': ['rgba(152, 221, 228, 0.14)', 'rgba(40, 48, 90, 0.08)'],
};

const ICON_GRADIENTS: Record<string, [string, string]> = {
  add: ['#98DDE4', '#5DA8D2'],
  'document-text': ['#FFFFFF', '#A0A0A0'],
  link: ['#A0DBFF', '#6EA0E6'],
  'cloud-upload': ['#98DDE4', '#508CC8'],
};

const ACCENT_COLORS: Record<string, string> = {
  add: '#98DDE4',
  'document-text': '#F4F4F4',
  link: '#A7D0FF',
  'cloud-upload': '#98DDE4',
};

interface SizePreset {
  container: ViewStyle;
  blurView: ViewStyle;
  card: ViewStyle;
  iconWrapper: ViewStyle;
  iconHalo?: ViewStyle;
  title: TextStyle;
  iconSize: number;
  chevronSize: number;
  footerGlow?: ViewStyle;
}

const SIZE_PRESETS: Record<ShortcutCardSize, SizePreset> = {
  default: {
    container: {
      marginBottom: 14,
      borderRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.3,
      shadowRadius: 12,
      elevation: 8,
    },
    blurView: {
      borderRadius: 16,
    },
    card: {
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 12,
      minHeight: 84,
    },
    iconWrapper: {
      width: 38,
      height: 38,
      borderRadius: 19,
    },
    iconHalo: {
      top: -8,
      left: -8,
      width: 54,
      height: 54,
      borderRadius: 27,
    },
    title: {
      fontSize: 13,
      marginTop: 8,
    },
    iconSize: 20,
    chevronSize: 18,
  },
  compact: {
    container: {
      marginBottom: 8,
      borderRadius: 16,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.35,
      shadowRadius: 16,
      elevation: 8,
    },
    blurView: {
      borderRadius: 16,
    },
    card: {
      borderRadius: 16,
      paddingHorizontal: 14,
      paddingVertical: 14,
      minHeight: 70,
    },
    iconWrapper: {
      width: 36,
      height: 36,
      borderRadius: 18,
    },
    title: {
      fontSize: 13,
      marginTop: 0,
    },
    iconSize: 20,
    chevronSize: 16,
    footerGlow: {
      height: 1.5,
    },
  },
};

export const ShortcutCard: React.FC<ShortcutCardProps> = ({
  icon,
  title,
  onPress,
  size = 'default',
}) => {
  const isCompact = size === 'compact';
  const preset = SIZE_PRESETS[size] ?? SIZE_PRESETS.default;
  const [startColor, endColor] = CARD_GRADIENTS[icon] ?? ['rgba(30, 34, 40, 0.6)', 'rgba(16, 18, 24, 0.45)'];
  const [iconStart, iconEnd] = ICON_GRADIENTS[icon] ?? ['rgba(152, 221, 228, 0.8)', 'rgba(90, 140, 190, 0.35)'];
  const accentColor = ACCENT_COLORS[icon] ?? '#98DDE4';
  const cardColors = isCompact
    ? ['rgba(28, 28, 30, 0.95)', 'rgba(18, 18, 20, 0.98)']
    : [startColor, endColor];
  const blurIntensity = isCompact ? 20 : 22;
  const compactBorderStyle = isCompact ? { borderColor: `${accentColor}30`, borderWidth: 1.5 } : undefined;

  const defaultContent = (
    <>
      <View style={styles.content}>
        <LinearGradient
          colors={[iconStart, iconEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.iconWrapper, preset.iconWrapper]}
        >
          <View style={[styles.iconHalo, preset.iconHalo]} />
          <Ionicons name={icon as any} size={preset.iconSize} color="#0A1018" style={styles.icon} />
        </LinearGradient>
        <Text style={[styles.title, preset.title]}>{title}</Text>
      </View>
      <View style={styles.footer}>
        <View style={[styles.footerGlow, preset.footerGlow]} />
        <Ionicons name="chevron-forward" size={preset.chevronSize} color="rgba(255, 255, 255, 0.65)" />
      </View>
    </>
  );

  const compactContent = (
    <View style={styles.compactRow}>
      <View style={[
        styles.iconWrapper,
        preset.iconWrapper,
        styles.compactIconWrapper,
        {
          backgroundColor: `${accentColor}18`,
          borderColor: `${accentColor}40`,
          borderWidth: 1.5,
        },
      ]}>
        <Ionicons name={icon as any} size={preset.iconSize} color={accentColor} style={styles.icon} />
      </View>
      <Text style={[styles.title, preset.title, styles.compactTitle]} numberOfLines={2}>
        {title}
      </Text>
      <View
        style={[
          styles.compactChevron,
          {
            borderColor: `${accentColor}35`,
            backgroundColor: `${accentColor}14`,
          },
        ]}
      >
        <Ionicons name="chevron-forward" size={preset.chevronSize} color={accentColor} />
      </View>
    </View>
  );

  return (
    <TouchableOpacity
      style={[styles.cardContainer, preset.container]}
      onPress={onPress}
      activeOpacity={0.85}
    >
      <BlurView intensity={blurIntensity} tint="dark" style={[styles.blurView, preset.blurView]}>
        <LinearGradient
          colors={cardColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={[styles.card, preset.card, isCompact && styles.compactCard, compactBorderStyle]}
        >
          {isCompact ? compactContent : defaultContent}
        </LinearGradient>
      </BlurView>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    width: CARD_WIDTH,
    shadowColor: '#98DDE4',
    overflow: 'visible',
  },
  blurView: {
    flex: 1,
    overflow: 'hidden',
  },
  card: {
    flex: 1,
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
  },
  compactCard: {
    justifyContent: 'center',
    borderWidth: 1.5,
  },
  iconWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(10, 16, 24, 0.3)',
  },
  iconHalo: {
    position: 'absolute',
    backgroundColor: 'rgba(255, 255, 255, 0.35)',
    opacity: 0.2,
  },
  icon: {
    zIndex: 1,
  },
  content: {
    alignItems: 'flex-start',
  },
  compactRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
  },
  compactIconWrapper: {
    marginRight: 14,
  },
  title: {
    color: '#FFFFFF',
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  compactTitle: {
    flex: 1,
    marginRight: 12,
    lineHeight: 18,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footerGlow: {
    flex: 1,
    height: 2,
    marginRight: 12,
    borderRadius: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  compactChevron: {
    width: 28,
    height: 28,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
