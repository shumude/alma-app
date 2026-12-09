import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import * as TrackingTransparency from 'expo-tracking-transparency';

export function useAppTrackingTransparency() {
  const [trackingStatus, setTrackingStatus] = useState<string | null>(null);
  const [hasRequested, setHasRequested] = useState(false);

  useEffect(() => {
    checkAndRequestTracking();
  }, []);

  const checkAndRequestTracking = async () => {
    // Only request on iOS
    if (Platform.OS !== 'ios') {
      setTrackingStatus('not-applicable');
      setHasRequested(true);
      return;
    }

    try {
      // Check current tracking permission status
      const { status } = await TrackingTransparency.getTrackingPermissionsAsync();
      setTrackingStatus(status);

      // If permission hasn't been determined yet, request it
      if (status === 'undetermined') {
        const { status: newStatus } = await TrackingTransparency.requestTrackingPermissionsAsync();
        setTrackingStatus(newStatus);
      }

      setHasRequested(true);
    } catch (error) {
      console.error('Error requesting tracking permission:', error);
      setHasRequested(true);
    }
  };

  return {
    trackingStatus,
    hasRequested,
    isTrackingGranted: trackingStatus === 'granted',
  };
}
