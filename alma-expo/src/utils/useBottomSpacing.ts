import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Custom hook that provides consistent bottom spacing to prevent content
 * from being hidden behind the floating glass navigation bar.
 *
 * Calculation:
 * - Navigation bar height: 64px
 * - Glass effects padding: 16px (8px top + 8px bottom)
 * - Buffer space: 20px
 * - Plus device safe area insets
 *
 * @returns bottom spacing value in pixels
 */
export const useBottomSpacing = () => {
  const insets = useSafeAreaInsets();

  const NAV_BAR_HEIGHT = 64;
  const GLASS_PADDING = 16;
  const BUFFER_SPACE = 8;

  return insets.bottom + NAV_BAR_HEIGHT + GLASS_PADDING + BUFFER_SPACE;
};

/**
 * Hook specifically for ScrollView contentContainerStyle
 * Provides object with paddingBottom property
 */
export const useBottomSpacingStyle = () => {
  const bottomSpacing = useBottomSpacing();

  return {
    paddingBottom: bottomSpacing
  };
};