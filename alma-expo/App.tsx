import React, { useEffect, useState } from 'react';
import { View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';

// Providers
import { NavigationProvider } from './src/contexts/NavigationContext';
import { CreditProvider } from './src/contexts/CreditContext';
import { DynamicCreditProvider } from './src/contexts/DynamicCreditContext';
import { TranscriptionProvider } from './src/contexts/TranscriptionContext';
import { UploadPolicyProvider } from './src/contexts/UploadPolicyContext';
import { UsageTrackingProvider } from './src/contexts/UsageTrackingContext';
import { RevenueCatProvider } from './src/contexts/RevenueCatContext';
import AlmaConfirmProvider from './src/components/AlmaConfirmProvider';
import { HybridUsageProvider } from './src/contexts/HybridUsageContext';
import { AudioPlayerProvider } from './src/services/trackPlayerService';
import { authService } from './src/services/auth';
import { useAppTrackingTransparency } from './src/hooks/useAppTrackingTransparency';
import { reviewService } from './src/services/reviewService';

// Screens
import FocusScreenNew from './src/screens/FocusScreenNew';
import LibraryScreen from './src/screens/LibraryScreen';
import CaptureScreen from './src/screens/CaptureScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import AddContentScreen from './src/screens/AddContentScreen';
import PracticeScreen from './src/screens/PracticeScreen';
import OtpVerificationScreen from './src/screens/OtpVerificationScreen';
import EmailInputScreen from './src/screens/EmailInputScreen';
import DisplayNameOnboardingScreen from './src/screens/DisplayNameOnboardingScreen';
import WelcomeOnboardingScreen from './src/screens/WelcomeOnboardingScreen';

// Navigation Types
import {
  RootStackParamList,
  AuthStackParamList,
  MainTabsParamList,
} from './src/types/navigation';

// Custom Glass Tab Bar
import { GlassTabBar } from './src/components/GlassTabBar';
import { OnboardingGuideWrapper } from './src/components/OnboardingGuideWrapper';
import { ErrorBoundary } from './src/components/ErrorBoundary';
import { checkRequiredModules } from './src/utils/nativeModules';
import * as Sentry from '@sentry/react-native';

Sentry.init({
  dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,

  // Adds more context data to events (IP address, cookies, user, etc.)
  // For more information, visit: https://docs.sentry.io/platforms/react-native/data-management/data-collected/
  sendDefaultPii: true,

  // Enable Logs
  enableLogs: false,

  // uncomment the line below to enable Spotlight (https://spotlightjs.com)
  // spotlight: __DEV__,
});

const Tab = createBottomTabNavigator<MainTabsParamList>();
const Stack = createNativeStackNavigator<RootStackParamList>();
const AuthStack = createNativeStackNavigator<AuthStackParamList>();

function MainTabs() {
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
      }}
      tabBar={(props) => <GlassTabBar {...props} />}
    >
      <Tab.Screen name="Library" component={LibraryScreen} />
      <Tab.Screen name="Focus" component={FocusScreenNew} />
      <Tab.Screen name="Capture" component={CaptureScreen} />
      <Tab.Screen name="Settings" component={SettingsScreen} />
    </Tab.Navigator>
  );
}

function AuthNavigator() {
  return (
    <AuthStack.Navigator
      screenOptions={{
        headerShown: false,
      }}
    >
      <AuthStack.Screen name="EmailInput" component={EmailInputScreen} />
      <AuthStack.Screen name="OtpVerification" component={OtpVerificationScreen} />
      <AuthStack.Screen name="DisplayNameOnboarding" component={DisplayNameOnboardingScreen} />
    </AuthStack.Navigator>
  );
}

function RootNavigator() {
  const [isInitializing, setIsInitializing] = useState(true);
  const [isSignedIn, setIsSignedIn] = useState(false);

  useEffect(() => {
    // Listen for auth state changes
    const unsubscribe = authService.addListener((state) => {
      setIsSignedIn(!!state.user);
      // Only set initializing to false, never back to true
      // This prevents remounting during login/logout operations
      if (state.isLoading === false && isInitializing) {
        setIsInitializing(false);
      }
    });

    // Set initial state from current auth state
    setIsSignedIn(!!authService.getCurrentUserId());
    const initialLoading = authService.getIsLoading();
    if (!initialLoading) {
      setIsInitializing(false);
    }

    return unsubscribe;
  }, [isInitializing]);

  // Show black screen only during initial session check
  if (isInitializing) {
    return <View style={{ flex: 1, backgroundColor: '#000' }} />;
  }

  return (
    <OnboardingGuideWrapper>
      <Stack.Navigator
        screenOptions={{
          headerShown: false,
        }}
      >
        {!isSignedIn ? (
          <Stack.Group>
            <Stack.Screen name="Welcome" component={WelcomeOnboardingScreen} />
            <Stack.Screen name="Auth" component={AuthNavigator} />
          </Stack.Group>
        ) : (
          <>
            <Stack.Screen name="Main" component={MainTabs} />
            <Stack.Screen name="AddContent" component={AddContentScreen} />
            <Stack.Screen
              name="Practice"
              component={PracticeScreen}
              options={{ presentation: 'modal' }}
            />
          </>
        )}
      </Stack.Navigator>
    </OnboardingGuideWrapper>
  );
}

export default Sentry.wrap(function App() {
  // Request App Tracking Transparency permission on iOS
  // This must happen before any ad initialization
  const { hasRequested, isTrackingGranted } = useAppTrackingTransparency();

  // Check native modules on startup
  useEffect(() => {
    console.log('🔍 [App] Checking native modules...');
    const moduleStatus = checkRequiredModules();
    
    if (moduleStatus.missing.length > 0) {
      console.warn('⚠️ [App] Missing modules:', moduleStatus.missing);
    }
  }, []);

  // Initialize review service and track app opens
  useEffect(() => {
    reviewService.initialize();
    reviewService.onAppOpen();
  }, []);

  // Don't render the app until ATT permission has been handled
  // This ensures we request permission before any ads are loaded
  if (!hasRequested) {
    return null;
  }

  return (
    <ErrorBoundary>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <SafeAreaProvider>
          <AudioPlayerProvider>
            <NavigationProvider>
              <CreditProvider>
                <DynamicCreditProvider>
                  <TranscriptionProvider>
                    <UploadPolicyProvider>
                      <UsageTrackingProvider>
                        <RevenueCatProvider>
                          <HybridUsageProvider>
                            <AlmaConfirmProvider>
                              <NavigationContainer>
                                <RootNavigator />
                              </NavigationContainer>
                            </AlmaConfirmProvider>
                          </HybridUsageProvider>
                        </RevenueCatProvider>
                      </UsageTrackingProvider>
                    </UploadPolicyProvider>
                  </TranscriptionProvider>
                </DynamicCreditProvider>
              </CreditProvider>
            </NavigationProvider>
          </AudioPlayerProvider>
        </SafeAreaProvider>
      </GestureHandlerRootView>
    </ErrorBoundary>
  );
});