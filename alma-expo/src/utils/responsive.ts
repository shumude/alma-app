import { Dimensions, Platform, PixelRatio } from 'react-native';

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

// Base dimensions (iPhone 14 Pro)
const baseWidth = 393;
const baseHeight = 852;

// Device size categories
export const getDeviceSize = () => {
  if (screenWidth < 375) return 'small'; // iPhone SE, 12 mini, 13 mini
  if (screenWidth < 400) return 'medium'; // iPhone 14, 15, 16
  if (screenWidth < 430) return 'large'; // iPhone 14 Plus, 15 Plus, 16 Plus
  return 'xlarge'; // iPhone 14 Pro Max, 15 Pro Max, 16 Pro Max
};

// Scale functions
export const scale = (size: number): number => {
  const ratio = screenWidth / baseWidth;
  const newSize = size * ratio;
  return Math.round(PixelRatio.roundToNearestPixel(newSize));
};

export const verticalScale = (size: number): number => {
  const ratio = screenHeight / baseHeight;
  const newSize = size * ratio;
  return Math.round(PixelRatio.roundToNearestPixel(newSize));
};

export const moderateScale = (size: number, factor: number = 0.5): number => {
  return size + (scale(size) - size) * factor;
};

// Time ago utility function
export const timeAgo = (dateString: string): string => {
  const now = new Date();
  const date = new Date(dateString);
  const diffInMs = now.getTime() - date.getTime();
  const diffInMinutes = Math.floor(diffInMs / (1000 * 60));
  const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60));
  const diffInDays = Math.floor(diffInMs / (1000 * 60 * 60 * 24));
  const diffInMonths = Math.floor(diffInDays / 30);
  const diffInYears = Math.floor(diffInDays / 365);

  if (diffInMinutes < 1) {
    return 'now';
  } else if (diffInMinutes < 60) {
    return `${diffInMinutes} min ago`;
  } else if (diffInHours < 24) {
    return `${diffInHours} hr ago`;
  } else if (diffInDays < 30) {
    return `${diffInDays} day${diffInDays === 1 ? '' : 's'} ago`;
  } else if (diffInMonths < 12) {
    return `${diffInMonths} month${diffInMonths === 1 ? '' : 's'} ago`;
  } else {
    return `${diffInYears} year${diffInYears === 1 ? '' : 's'} ago`;
  }
};

export const moderateVerticalScale = (size: number, factor: number = 0.5): number => {
  return size + (verticalScale(size) - size) * factor;
};

// Font scaling
export const fontSize = (size: number): number => {
  const deviceSize = getDeviceSize();
  const scaleFactor = deviceSize === 'small' ? 0.85 : 
                      deviceSize === 'medium' ? 0.92 : 
                      deviceSize === 'large' ? 1 : 1.08;
  return Math.round(size * scaleFactor);
};

// Spacing scaling
export const spacing = (size: number): number => {
  return moderateScale(size, 0.3);
};

// Component dimensions
export const dimensions = {
  // Navigation
  tabBarHeight: () => {
    const deviceSize = getDeviceSize();
    const hasNotch = Platform.OS === 'ios' && screenHeight >= 812;
    const baseHeight = hasNotch ? 85 : 60;
    return deviceSize === 'small' ? baseHeight - 5 :
           deviceSize === 'large' || deviceSize === 'xlarge' ? baseHeight + 5 :
           baseHeight;
  },
  
  // Cards
  heroCardHeight: () => {
    const deviceSize = getDeviceSize();
    return deviceSize === 'small' ? 180 :
           deviceSize === 'medium' ? 200 :
           deviceSize === 'large' ? 240 :
           280;
  },
  
  heroCardWidth: () => {
    const padding = spacing(32);
    return screenWidth - padding * 2;
  },
  
  compactCardHeight: () => moderateVerticalScale(72),
  
  // Buttons
  fabSize: () => {
    const deviceSize = getDeviceSize();
    return deviceSize === 'small' ? 52 : 
           deviceSize === 'large' || deviceSize === 'xlarge' ? 60 : 
           56;
  },
  
  recordButtonSize: () => {
    const deviceSize = getDeviceSize();
    return deviceSize === 'small' ? 68 : 
           deviceSize === 'large' || deviceSize === 'xlarge' ? 76 : 
           72;
  },
  
  // Safe areas
  topPadding: () => {
    const hasNotch = Platform.OS === 'ios' && screenHeight >= 812;
    const hasDynamicIsland = Platform.OS === 'ios' && screenHeight >= 932; // iPhone 14 Pro and later
    return hasDynamicIsland ? 59 : hasNotch ? 44 : 20;
  },
  
  bottomPadding: () => {
    const hasNotch = Platform.OS === 'ios' && screenHeight >= 812;
    return hasNotch ? 34 : 0;
  },
  
  // Modal-specific dimensions
  modalHeaderHeight: () => {
    const hasNotch = Platform.OS === 'ios' && screenHeight >= 812;
    const hasDynamicIsland = Platform.OS === 'ios' && screenHeight >= 932;
    const baseHeight = spacing(56);
    const safeAreaTop = hasDynamicIsland ? 59 : hasNotch ? 44 : 20;
    return baseHeight + safeAreaTop + spacing(8); // Extra padding for safety
  },
  
  safeModalPadding: () => {
    const hasNotch = Platform.OS === 'ios' && screenHeight >= 812;
    const hasDynamicIsland = Platform.OS === 'ios' && screenHeight >= 932;
    return {
      top: hasDynamicIsland ? spacing(8) : hasNotch ? spacing(6) : spacing(4),
      bottom: hasNotch ? spacing(6) : spacing(4),
      horizontal: spacing(16),
    };
  },
};

// Responsive styles helper
export const responsive = {
  width: screenWidth,
  height: screenHeight,
  isSmallDevice: screenWidth < 375,
  isMediumDevice: screenWidth >= 375 && screenWidth < 400,
  isLargeDevice: screenWidth >= 400 && screenWidth < 430,
  isXLargeDevice: screenWidth >= 430,
  hasNotch: Platform.OS === 'ios' && screenHeight >= 812,
  hasDynamicIsland: Platform.OS === 'ios' && screenHeight >= 932,
  
  // Padding helpers
  paddingHorizontal: (base: number = 24) => ({
    paddingHorizontal: spacing(base),
  }),
  
  paddingVertical: (base: number = 16) => ({
    paddingVertical: verticalScale(base),
  }),
  
  // Margin helpers
  marginHorizontal: (base: number = 24) => ({
    marginHorizontal: spacing(base),
  }),
  
  marginVertical: (base: number = 16) => ({
    marginVertical: verticalScale(base),
  }),
  
  // Font helpers
  text: (size: number, weight: '400' | '500' | '600' | '700' = '400') => ({
    fontSize: fontSize(size),
    fontWeight: weight,
  }),
  
  // Container helpers
  container: {
    flex: 1,
    paddingHorizontal: spacing(24),
  },
  
  centerContent: {
    flex: 1,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
};

export default {
  scale,
  verticalScale,
  moderateScale,
  moderateVerticalScale,
  fontSize,
  spacing,
  dimensions,
  responsive,
  getDeviceSize,
  timeAgo,
};