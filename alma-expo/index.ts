import 'react-native-get-random-values';

import { registerRootComponent } from 'expo';
import TrackPlayer from 'react-native-track-player';
import mobileAds from 'react-native-google-mobile-ads';

import App from './App';

// Global unhandled promise rejection handler
const handleUnhandledRejection = (event: PromiseRejectionEvent) => {
  console.error('🔥 [Unhandled Promise Rejection]:', event.reason);
  
  // Prevent default crash behavior
  event.preventDefault();
  
  // You can send to Sentry here if needed
  // Sentry.captureException(event.reason);
};

// Register handler (works in React Native environment)
if (typeof global !== 'undefined') {
  const originalHandler = global.Promise;
  if (originalHandler) {
    // @ts-ignore - React Native specific
    global.onunhandledrejection = handleUnhandledRejection;
  }
}

// Initialize Google Mobile Ads SDK
let admobInitialized = false;
mobileAds()
  .initialize()
  .then(adapterStatuses => {
    console.log('[AdMob] SDK initialized', adapterStatuses);
    admobInitialized = true;
    // Make it globally accessible for ad components to check
    (global as any).__admobInitialized = true;
  })
  .catch(error => {
    console.error('[AdMob] Failed to initialize SDK:', error);
    admobInitialized = false;
    (global as any).__admobInitialized = false;
  });

// Register playback service for background audio and lock screen controls
TrackPlayer.registerPlaybackService(() => require('./src/services/playbackService').PlaybackService);

// registerRootComponent calls AppRegistry.registerComponent('main', () => App);
// It also ensures that whether you load the app in Expo Go or in a native build,
// the environment is set up appropriately
registerRootComponent(App);
