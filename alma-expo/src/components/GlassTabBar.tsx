import React, { useEffect, useMemo } from 'react';
import {
  View,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  Text,
  Platform,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import * as Haptics from 'expo-haptics';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  interpolate,
  Extrapolate,
  Easing,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { LiquidGlassView } from '@callstack/liquid-glass';
import { spacing } from '../utils/responsive';
import { useNavigation } from '../contexts/NavigationContext';
import { LIQUID_GLASS_AVAILABLE } from '../utils/deviceCapabilities';

const { width: screenWidth } = Dimensions.get('window');

interface GlassTabBarProps {
  state: any;
  descriptors: any;
  navigation: any;
}

export function GlassTabBar({ state, descriptors, navigation }: GlassTabBarProps) {
  const insets = useSafeAreaInsets();
  const {
    focusMode,
    setFocusMode,
    activeFocusTab,
    setActiveFocusTab,
    isAskViewOpen,
    showTabBarBackdrop,
    tabBarBackdropMultiplier,
  } = useNavigation();

  const pillPosition = useSharedValue(0);
  const pillScale = useSharedValue(1);
  const morphProgress = useSharedValue(focusMode === 'focus' ? 1 : 0);


  // Memoized layout calculations to prevent unnecessary recalculations
  const layoutConfig = useMemo(() => {
    const containerPadding = spacing(10);
    const containerOuterWidth = Math.min(screenWidth * 0.82, screenWidth - spacing(36));
    const containerWidth = containerOuterWidth - containerPadding * 2;
    const mainTabWidth = containerWidth / 4; // 4 main tabs
    const backButtonWidth = 60;
    const focusTabsWidth = containerWidth - backButtonWidth;
    const focusTabWidth = focusTabsWidth / 3; // 3 focus tabs (Read, Study, Practice)
    const pillWidth = focusMode === 'focus' ? Math.max(focusTabWidth - 4, 48) : 48;
    const pillHeight = focusMode === 'focus' ? 38 : 46;
    const pillVerticalOffset = (52 - pillHeight) / 2;
    const tabBarVisualHeight = 52 + spacing(5) * 2;

    return {
      containerPadding,
      containerOuterWidth,
      containerWidth,
      mainTabWidth,
      backButtonWidth,
      focusTabsWidth,
      focusTabWidth,
      pillWidth,
      pillHeight,
      pillVerticalOffset,
      tabBarVisualHeight,
    };
  }, [focusMode, screenWidth]);

  const {
    containerPadding,
    containerOuterWidth,
    mainTabWidth,
    backButtonWidth,
    focusTabWidth,
    pillWidth,
    pillHeight,
    pillVerticalOffset,
    tabBarVisualHeight,
  } = layoutConfig;

  // Unified animation effect - synchronizes morphing and pill positioning
  useEffect(() => {
    if (isAskViewOpen) return;

    // Animate mode morphing (main ↔ focus)
    const targetProgress = focusMode === 'focus' ? 1 : 0;
    morphProgress.value = withTiming(targetProgress, { duration: 300 });

    // Calculate pill target position
    let targetPosition: number;

    if (focusMode === 'main') {
      // Main mode: icon-based positioning with adjustment for settings tab
      const iconOffsetByIndex = [0, 0, 0, 1.5];
      const iconOffset = iconOffsetByIndex[state.index] ?? 0;
      const basePosition =
        containerPadding + (state.index * mainTabWidth) + (mainTabWidth - pillWidth) / 2;
      targetPosition = basePosition + iconOffset;
    } else {
      // Focus mode: positioning for reader, study, or practice tabs
      const focusTabIndex =
        activeFocusTab === 'reader' ? 0 : activeFocusTab === 'study' ? 1 : 2;
      const focusTabsStartPosition = containerPadding + backButtonWidth;
      targetPosition =
        focusTabsStartPosition +
        (focusTabIndex * focusTabWidth) +
        (focusTabWidth - pillWidth) / 2;
    }

    // Apply spring animation to pill position
    pillPosition.value = withTiming(targetPosition, {
      duration: 280,
      easing: Easing.out(Easing.cubic),
    });
  }, [focusMode, state.index, activeFocusTab, mainTabWidth, pillWidth, containerPadding, backButtonWidth, focusTabWidth, isAskViewOpen]);

  const pillAnimatedStyle = useAnimatedStyle(() => {
    return {
      transform: [
        { translateX: pillPosition.value },
        { scale: pillScale.value },
      ],
    };
  });

  // Animated styles for cross-fade morphing
  const mainContentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(morphProgress.value, [0, 1], [1, 0], Extrapolate.CLAMP),
  }));

  const focusContentAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(morphProgress.value, [0, 1], [0, 1], Extrapolate.CLAMP),
  }));

  const getIconName = (routeName: string): keyof typeof Ionicons.glyphMap => {
    switch (routeName) {
      case 'Library':
        return 'library-outline';
      case 'Focus':
        return 'book-outline';
      case 'Capture':
        return 'mic-outline';
      case 'Settings':
        return 'settings-outline';
      default:
        return 'help-outline';
    }
  };

  const handleMainTabPress = (route: any, isFocused: boolean, index: number) => {
    const event = navigation.emit({
      type: 'tabPress',
      target: route.key,
      canPreventDefault: true,
    });

    if (!isFocused && !event.defaultPrevented) {
      // Haptic feedback on tab change
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      // Scale animation on press
      pillScale.value = withTiming(0.96, { duration: 120, easing: Easing.out(Easing.quad) }, () => {
        pillScale.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) });
      });

      navigation.navigate(route.name, route.params);
    }
  };

  const handleFocusTabPress = (tabKey: string) => {
    // Haptic feedback on tab change
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

    // Scale animation on press
    pillScale.value = withTiming(0.96, { duration: 120, easing: Easing.out(Easing.quad) }, () => {
      pillScale.value = withTiming(1, { duration: 180, easing: Easing.out(Easing.cubic) });
    });

    if (tabKey === 'back') {
      // Handle back to library
      setFocusMode('main');
      navigation.navigate('Library');
    } else {
      // Handle focus tab change (reader, study, practice)
      setActiveFocusTab(tabKey as any);
    }
  };

  // Hide tab bar when Ask view is open (after all hooks have been declared)
  if (isAskViewOpen) {
    return null;
  }

  return (
    <View style={styles.container}>
      {/* Optional backdrop that extends above and behind the tab bar when a player is present */}
      {showTabBarBackdrop && (
        <View
          pointerEvents="none"
          style={[
            styles.backdropWrapper,
            { bottom: insets.bottom + 16 },
          ]}
        >
          <View
            style={[
              styles.backdropShadow,
              { width: containerOuterWidth, height: Math.round(tabBarVisualHeight * tabBarBackdropMultiplier) },
            ]}
          />
          {LIQUID_GLASS_AVAILABLE ? (
            <>
              <LiquidGlassView
                effect="regular"
                colorScheme="dark"
                style={[styles.backdropBase, { width: containerOuterWidth, height: Math.round(tabBarVisualHeight * tabBarBackdropMultiplier) }]}
              />
              <LiquidGlassView
                effect="regular"
                colorScheme="dark"
                style={[styles.backdropSurface, { width: containerOuterWidth, height: Math.round(tabBarVisualHeight * tabBarBackdropMultiplier) }]}
              />
            </>
          ) : (
            <View
              style={[
                styles.backdropBase,
                styles.fallbackBorder,
                { width: containerOuterWidth, height: Math.round(tabBarVisualHeight * tabBarBackdropMultiplier) }
              ]}
            >
              <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFillObject} />
            </View>
          )}
        </View>
      )}
      <View style={[styles.pillContainer, { paddingBottom: insets.bottom + 16 }]}>
        {/* Advanced Glass Surface Architecture */}
        <View style={[
          styles.glassContainer,
          !LIQUID_GLASS_AVAILABLE && styles.fallbackBorderStrong,
        ]}>
          {/* Liquid Glass Base */}
          {LIQUID_GLASS_AVAILABLE ? (
            <LiquidGlassView
              pointerEvents="none"
              style={styles.liquidGlassBase}
              effect="regular"
              colorScheme="dark"
              tintColor="rgba(112, 182, 210, 0.35)"
            />
          ) : (
            <View pointerEvents="none" style={[styles.liquidGlassBase, styles.fallbackBorder]}>
              <BlurView intensity={30} tint="dark" style={StyleSheet.absoluteFill} />
              {/* Iridescent tint to keep visual richness */}
              <LinearGradient
                pointerEvents="none"
              colors={[
                'rgba(255, 0, 153, 0.04)',
                'rgba(0, 204, 255, 0.04)',
                'rgba(0, 255, 153, 0.035)',
              ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={StyleSheet.absoluteFill}
              />
            </View>
          )}
          {/* Iridescent overlay - smooth cyan to purple gradient */}
          <LinearGradient
            pointerEvents="none"
            colors={[
              'rgba(172, 227, 234, 0.25)',   // #ACE3EA - light cyan
              'rgba(210, 188, 234, 0.25)',   // #D2BCEA - light purple
            ]}
            start={{ x: 0.0, y: 0.5 }}
            end={{ x: 1.0, y: 0.5 }}
            style={styles.iridescentLayer}
          />

          {/* Content - removed darkTintOverlay */}
          <View style={styles.tabBar}>
                {/* Animated Glass/Water Droplet Selection */}
                <Animated.View style={[
                  styles.selectionPill,
                  pillAnimatedStyle,
                  {
                    top: pillVerticalOffset,
                    width: pillWidth,
                    height: pillHeight,
                    borderRadius: pillHeight / 2,
                  }
                ]}>

                  {/* Main glass bubble */}
                  {LIQUID_GLASS_AVAILABLE ? (
                    <LiquidGlassView
                      effect="clear"
                      colorScheme="dark"
                      interactive={true}
                      style={[
                        styles.glassDroplet,
                        { borderRadius: pillHeight / 2 }
                      ]}
                    >
                      <View
                        style={[
                          styles.waterTint,
                          { borderRadius: (pillHeight - 3) / 2 }
                        ]}
                      />
                    </LiquidGlassView>
                  ) : (
                    <View style={[styles.glassDroplet, { borderRadius: pillHeight / 2 }] }>
                      <BlurView intensity={28} tint="dark" style={StyleSheet.absoluteFill} />
                      <View
                        style={[
                          styles.waterTint,
                          { borderRadius: (pillHeight - 3) / 2, backgroundColor: 'rgba(255,255,255,0.03)' }
                        ]}
                      />
                    </View>
                  )}
                </Animated.View>

                {/* Tab Content - Animated cross-fade */}
                <View style={{ flex: 1, flexDirection: 'row', height: 42, alignItems: 'center', position: 'relative' }}>
                  {/* Main mode content - Icons */}
                  <Animated.View style={[
                    {
                      flex: 1,
                      flexDirection: 'row',
                      height: 42,
                      alignItems: 'center',
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: 0
                    },
                    mainContentAnimatedStyle
                  ]}>
                    {state.routes.map((route: any, index: number) => {
                      const { options } = descriptors[route.key];
                      const isFocused = state.index === index;

                      return (
                        <TouchableOpacity
                          key={route.key}
                          style={styles.tabItem}
                          onPress={() => handleMainTabPress(route, isFocused, index)}
                          activeOpacity={0.7}
                        >
                          <View style={styles.iconContainer}>
                            <Ionicons
                              name={getIconName(route.name)}
                              size={24}
                              color={isFocused ? '#ffffff' : 'rgba(255, 255, 255, 0.55)'}
                            />
                          </View>
                        </TouchableOpacity>
                      );
                    })}
                  </Animated.View>

                  {/* Focus mode content - Back button + Text tabs */}
                  <Animated.View style={[
                    {
                      flex: 1,
                      flexDirection: 'row',
                      height: 42,
                      alignItems: 'center',
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: 0
                    },
                    focusContentAnimatedStyle
                  ]}>
                    {/* Back button */}
                    <TouchableOpacity
                      style={[styles.tabItem, styles.backTabItem, { width: backButtonWidth }]}
                      onPress={() => handleFocusTabPress('back')}
                      activeOpacity={0.7}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                        <Ionicons
                          name="chevron-back"
                          size={18}
                          color="#ffffff"
                        />
                        <Ionicons
                          name="library"
                          size={20}
                          color="#ffffff"
                        />
                      </View>
                    </TouchableOpacity>

                    {/* Focus tabs container - Static layout */}
                    <View style={styles.focusTabsContainer}>
                      <TouchableOpacity
                        style={styles.focusTabItemStatic}
                        onPress={() => handleFocusTabPress('reader')}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.tabText, activeFocusTab === 'reader' && styles.activeTabText]}>
                          Read
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.focusTabItemStatic}
                        onPress={() => handleFocusTabPress('study')}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.tabText, activeFocusTab === 'study' && styles.activeTabText]}>
                          Study
                        </Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.focusTabItemStatic}
                        onPress={() => handleFocusTabPress('practice')}
                        activeOpacity={0.7}
                      >
                        <Text style={[styles.tabText, activeFocusTab === 'practice' && styles.activeTabText]}>
                          Practice
                        </Text>
                      </TouchableOpacity>
                    </View>
                  </Animated.View>
                </View>
              </View>

        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'transparent',
    zIndex: 1000,
  },
  backdropWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 0,
  },
  backdropShadow: {
    position: 'absolute',
    bottom: 0,
    borderRadius: 32,
    backgroundColor: 'rgba(0,0,0,0.35)',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 24,
    opacity: 0.6,
  },
  backdropBase: {
    position: 'absolute',
    bottom: 0,
    borderRadius: 32,
    overflow: 'hidden',
    backgroundColor: 'transparent',
  },
  backdropSurface: {
    position: 'absolute',
    bottom: 0,
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  // Subtle border for non-liquid-glass fallback
  fallbackBorder: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.36)',
  },
  // Stronger hairline for main glass container so edge is visible above overlays
  fallbackBorderStrong: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.40)',
  },
  edgeShine: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 8,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    overflow: 'hidden',
    pointerEvents: 'none',
  },
  edgeBorder: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    backgroundColor: 'rgba(255,255,255,0.16)',
    opacity: 0.7,
    pointerEvents: 'none',
  },
  backdropGradient: {
    flex: 1,
  },
  pillContainer: {
    alignItems: 'center',
    paddingHorizontal: spacing(14),
  },
  glassContainer: {
    position: 'relative',
    borderRadius: 32,
    // Container width stays in sync with runtime calculations
    width: Math.min(screenWidth * 0.82, screenWidth - spacing(36)),
    transform: [{ perspective: 1000 }],
  },

  // Layer 1: Deep Shadow
  deepShadow: {
    position: 'absolute',
    top: 6,
    left: 2,
    right: 2,
    bottom: -6,
    borderRadius: 30,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.3,
    shadowRadius: 32,
    elevation: 15,
    pointerEvents: 'none',
  },

  // Layer 2: Base Blur
  baseBlur: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 32,
    overflow: 'hidden',
    backgroundColor: 'rgba(20, 20, 20, 0.8)',
    pointerEvents: 'none',
  },

  // Layer 3: Mid Glass
  midGlass: {
    position: 'absolute',
    top: 1,
    left: 1,
    right: 1,
    bottom: 1,
    borderRadius: 31,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    pointerEvents: 'none',
  },

  // Liquid Glass Base
  liquidGlassBase: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 32,
    overflow: 'hidden',
    // Transparent to let LiquidGlass + background show through
    backgroundColor: 'transparent',
    pointerEvents: 'none',
  },

  distortionLayer: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    transform: [{ skewX: '0.5deg' }, { skewY: '-0.3deg' }],
  },

  // Chromatic Aberration Layers
  chromaticLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 32,
    opacity: 0.08,
    pointerEvents: 'none',
  },

  redChannel: {
    backgroundColor: 'rgba(255, 0, 100, 0.6)',
    transform: [{ translateX: -0.8 }, { translateY: 0.3 }],
    borderWidth: 1,
    borderColor: 'rgba(255, 50, 150, 0.3)',
  },

  greenChannel: {
    backgroundColor: 'rgba(0, 255, 100, 0.6)',
    transform: [{ translateX: 0.4 }, { translateY: -0.6 }],
    borderWidth: 1,
    borderColor: 'rgba(50, 255, 150, 0.3)',
  },

  blueChannel: {
    backgroundColor: 'rgba(100, 0, 255, 0.6)',
    transform: [{ translateX: 0.8 }, { translateY: 0.4 }],
    borderWidth: 1,
    borderColor: 'rgba(150, 50, 255, 0.3)',
  },

  // Iridescent Layer
  iridescentLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 32,
    pointerEvents: 'none',
  },

  // Removed darkTintOverlay - was causing excessive darkness with 52% black overlay

  // Surface Glass
  surfaceGlass: {
    borderRadius: 32,
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    shadowColor: 'rgba(255, 255, 255, 0.8)',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.9,
    shadowRadius: 0,
  },

  surfaceGradient: {
    borderRadius: 30.5,
  },


  // Corner Refractions
  cornerRefractions: {
    position: 'absolute',
    top: 2,
    left: 2,
    right: 2,
    bottom: 2,
    borderRadius: 30,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    shadowColor: 'rgba(0, 255, 200, 0.3)',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    pointerEvents: 'none',
  },

  tabBar: {
    flexDirection: 'row',
    height: 52,
    paddingVertical: spacing(5),
    paddingHorizontal: spacing(10),
    position: 'relative',
    alignItems: 'center',
  },

  selectionPill: {
    position: 'absolute',
  },

  // Water droplet shadow
  dropletShadow: {
    position: 'absolute',
    top: 2,
    left: 2,
    right: 2,
    bottom: -2,
    borderRadius: 22,
    backgroundColor: 'rgba(0, 0, 0, 0.12)',
    shadowColor: 'rgba(0, 0, 0, 0.25)',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.35,
    shadowRadius: 6,
    elevation: 4,
  },

  // Main glass bubble
  glassDroplet: {
    flex: 1,
    borderRadius: 24,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },

  // Water-like gradient
  waterGradient: {
    flex: 1,
    borderRadius: 22.5,
    position: 'relative',
  },

  // Subtle internal tint to differentiate from background
  waterTint: {
    flex: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.008)',
  },


  // Outer rim highlight removed for flatter look

  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
    height: 42,
  },

  iconContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 42,
    height: 42,
    borderRadius: 21,
  },

  // Focus mode styles
  backTabItem: {
    flex: 0,
    justifyContent: 'center',
    alignItems: 'center',
    paddingLeft: 6,
    paddingRight: 6,
    marginRight: 2,
  },

  focusTabsContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    height: 42,
  },

  focusTabItemStatic: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 42,
    zIndex: 10,
  },

  tabText: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '500',
    textAlign: 'center',
    includeFontPadding: false,
    lineHeight: 18,
  },

  activeTabText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },

  backTabText: {
    fontSize: 14,
    color: '#FFFFFF',
    fontWeight: '500',
  },
});
