import { fontSize, spacing, moderateScale } from '../utils/responsive';

const baseTheme = {
  colors: {
    // Primary colors - New teal palette
    primary: '#317D7D',      // Dark teal primary
    primaryDark: '#2A6B6B',
    primaryLight: '#7DC2C7',
    
    // Accent colors - New complementary palette
    accent: '#98DDE4',       // Light blue-green accent
    accentLight: '#A3D0D4',  // Lighter teal-mint
    accentGold: '#F4D03F',   // Gold for achievements
    accentPurple: '#9B7EDE', // Purple for special features
    
    // Gradient colors
    gradientStart: '#317D7D',
    gradientMid: '#7DC2C7',
    gradientEnd: '#98DDE4',
    
    // Neutral colors - Premium dark mode
    background: '#000000',    // Pure black background
    backgroundLight: '#000000',
    surface: '#000000',       // Pure black surface
    surfaceLight: '#243640',
    card: 'rgba(26, 39, 48, 0.95)', // Translucent cards
    
    // Glass effects
    glass: 'rgba(255, 255, 255, 0.05)',
    glassLight: 'rgba(255, 255, 255, 0.08)',
    glassBorder: 'rgba(255, 255, 255, 0.1)',
    
    // Text colors - Optimized for dark mode
    text: {
      primary: '#F7F9FA',
      secondary: '#B8C5CE',
      tertiary: '#7A8B95',
      inverse: '#0A1419',
      accent: '#98DDE4',
    },
    
    // Semantic colors
    success: '#4ADE80',
    warning: '#FCD34D',
    error: '#F87171',
    info: '#60A5FA',
    
    // Border and divider
    border: 'rgba(255, 255, 255, 0.08)',
    divider: 'rgba(255, 255, 255, 0.05)',
    
    // Shadows and glows
    shadow: 'rgba(0, 0, 0, 0.4)',
    glow: 'rgba(152, 221, 228, 0.3)',
    glowStrong: 'rgba(152, 221, 228, 0.5)',
  },
  
  typography: {
    // Font families
    fontFamily: {
      regular: 'System',
      medium: 'System',
      semibold: 'System',
      bold: 'System',
    },
    
    // Responsive font sizes
    fontSize: {
      xs: fontSize(12),
      sm: fontSize(14),
      base: fontSize(16),
      lg: fontSize(18),
      xl: fontSize(20),
      '2xl': fontSize(24),
      '3xl': fontSize(28),
      '4xl': fontSize(32),
      '5xl': fontSize(36),
    },
    
    // Line heights
    lineHeight: {
      tight: 1.2,
      normal: 1.5,
      relaxed: 1.75,
    },
    
    // Font weights
    fontWeight: {
      regular: '400' as '400',
      medium: '500' as '500',
      semibold: '600' as '600',
      bold: '700' as '700',
    },
  },
  
  // Responsive spacing
  spacing: {
    xs: spacing(4),
    sm: spacing(8),
    md: spacing(12),
    lg: spacing(16),
    xl: spacing(20),
    '2xl': spacing(24),
    '3xl': spacing(32),
    '4xl': spacing(40),
    '5xl': spacing(48),
  },
  
  // Responsive border radius
  borderRadius: {
    sm: moderateScale(8),
    md: moderateScale(12),
    lg: moderateScale(16),
    xl: moderateScale(20),
    '2xl': moderateScale(24),
    full: 999,
  },
  
  shadows: {
    sm: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.15,
      shadowRadius: 4,
      elevation: 2,
    },
    md: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.2,
      shadowRadius: 10,
      elevation: 4,
    },
    lg: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.25,
      shadowRadius: 16,
      elevation: 8,
    },
    xl: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 12 },
      shadowOpacity: 0.3,
      shadowRadius: 24,
      elevation: 12,
    },
    glow: {
      shadowColor: '#98DDE4',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0.4,
      shadowRadius: 20,
      elevation: 10,
    },
    inner: {
      shadowColor: '#000',
      shadowOffset: { width: 0, height: -2 },
      shadowOpacity: 0.2,
      shadowRadius: 8,
      elevation: -2,
    },
  },
  
  animation: {
    duration: {
      instant: 100,
      fast: 200,
      normal: 300,
      slow: 500,
      verySlow: 800,
    },
    easing: {
      default: 'ease-in-out',
      spring: { damping: 15, stiffness: 150 },
      bounce: { damping: 10, stiffness: 200 },
      smooth: { damping: 20, stiffness: 100 },
    },
  },
  
  // Premium glass effects
  glass: {
    light: {
      backgroundColor: 'rgba(255, 255, 255, 0.05)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.1)',
    },
    medium: {
      backgroundColor: 'rgba(255, 255, 255, 0.08)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.15)',
    },
    dark: {
      backgroundColor: 'rgba(0, 0, 0, 0.3)',
      borderWidth: 1,
      borderColor: 'rgba(255, 255, 255, 0.1)',
    },
    colored: {
      backgroundColor: 'rgba(152, 221, 228, 0.1)',
      borderWidth: 1,
      borderColor: 'rgba(152, 221, 228, 0.2)',
    },
  },
  
  // Gradient presets
  gradients: {
    primary: ['#317D7D', '#7DC2C7', '#98DDE4'],
    dark: ['#0A1419', '#1A2730', '#243640'],
    accent: ['#98DDE4', '#A3D0D4', '#7DC2C7'],
    subtle: ['rgba(152, 221, 228, 0.1)', 'rgba(152, 221, 228, 0.05)', 'transparent'],
    glow: ['rgba(152, 221, 228, 0.3)', 'rgba(152, 221, 228, 0.1)', 'transparent'],
  },
};

export const theme = baseTheme;
export type Theme = typeof theme;