import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Platform } from 'react-native';
import { RewardedAd, RewardedAdEventType, AdEventType, TestIds } from 'react-native-google-mobile-ads';
import { Ionicons } from '@expo/vector-icons';
import { useUsageTracking } from '../contexts/UsageTrackingContext';
import { supabase } from '../config/supabase';

// AdMob Ad Unit IDs - Production
const adUnitId = Platform.OS === 'ios'
  ? process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED_UNIT_ID || TestIds.REWARDED
  : 'ca-app-pub-xxxxxxxxxxxxx/yyyyyyyyyy'; // Android ad unit (add when ready)

interface RewardedAdRefillProps {
  onRefillComplete?: () => void;
}

export const RewardedAdRefill: React.FC<RewardedAdRefillProps> = ({
  onRefillComplete,
}) => {
  const [ad, setAd] = useState<RewardedAd | null>(null);
  const [adLoaded, setAdLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [adFailed, setAdFailed] = useState(false);
  const [rewardAmount, setRewardAmount] = useState(5); // Default display value
  const { watchAd } = useUsageTracking();

  const loadNewAd = useCallback(() => {
    console.log('[RewardedAd] Initializing ad with unit ID:', adUnitId);
    const rewardedAd = RewardedAd.createForAdRequest(adUnitId, {
      requestNonPersonalizedAdsOnly: false,
    });

    const loadedListener = rewardedAd.addAdEventListener(RewardedAdEventType.LOADED, () => {
      console.log('[RewardedAd] Ad loaded successfully');
      setAdLoaded(true);
      setLoading(false);
    });

    const earnedListener = rewardedAd.addAdEventListener(
      RewardedAdEventType.EARNED_REWARD,
      async (reward) => {
        console.log('[RewardedAd] User earned reward:', reward);
        console.log('[RewardedAd] Reward amount from AdMob:', reward.amount);
        console.log('[RewardedAd] Reward type:', reward.type);
        console.log('[RewardedAd] Using ad unit:', adUnitId);
        console.log('[RewardedAd] Dev mode:', __DEV__);

        // Use the dynamic reward amount from AdMob
        const creditsToGrant = reward.amount || 5; // Fallback to 5 if not set
        console.log('[RewardedAd] Credits to grant:', creditsToGrant);

        setRewardAmount(creditsToGrant);
        await handleRewardEarned(creditsToGrant);
      },
    );

    const errorListener = rewardedAd.addAdEventListener(
      AdEventType.ERROR,
      (error) => {
        console.error('[RewardedAd] Ad error:', error);
        setLoading(false);
        setAdLoaded(false);
        setAdFailed(true);
      },
    );

    setAd(rewardedAd);
    setLoading(true);
    console.log('[RewardedAd] Loading ad...');
    rewardedAd.load();

    return () => {
      loadedListener();
      earnedListener();
      errorListener();
    };
  }, []);

  useEffect(() => {
    return loadNewAd();
  }, [loadNewAd]);

  const handleRewardEarned = async (creditsToGrant: number) => {
    try {
      console.log(`[RewardedAd] Granting ${creditsToGrant} credits from AdMob reward`);

      // Grant credits using the watchAd function
      const success = await watchAd(creditsToGrant);

      if (!success) {
        Alert.alert('Error', 'Failed to grant credits. Please try again.');
        return;
      }

      Alert.alert(
        'Credits Added!',
        `You've received ${creditsToGrant} credits!`,
        [
          {
            text: 'OK',
            onPress: () => onRefillComplete?.(),
          },
        ],
      );
    } catch (error) {
      console.error('Error granting reward:', error);
      Alert.alert('Error', 'Failed to grant credits. Please contact support.');
    }
  };

  const showAd = async () => {
    console.log('[RewardedAd] Show button pressed. Ad loaded:', adLoaded, 'Ad exists:', !!ad);

    if (!ad || !adLoaded) {
      console.error('[RewardedAd] Ad not ready');
      return;
    }

    try {
      console.log('[RewardedAd] Showing ad...');
      await ad.show();
      console.log('[RewardedAd] Ad shown successfully');

      // Load a fresh ad instance for next time
      console.log('[RewardedAd] Loading next ad...');
      loadNewAd();
    } catch (error) {
      console.error('[RewardedAd] Error showing ad:', error);
    }
  };

  return (
    <TouchableOpacity
      style={[styles.button, (!adLoaded || loading || adFailed) && styles.buttonDisabled]}
      onPress={showAd}
      disabled={!adLoaded || loading || adFailed}
    >
      <Ionicons
        name="play-circle-outline"
        size={20}
        color={(!adLoaded || loading || adFailed) ? '#666' : '#98DDE4'}
      />
      {loading ? (
        <Text style={[styles.buttonText, styles.buttonTextDisabled]}>Loading ad...</Text>
      ) : adFailed ? (
        <Text style={[styles.buttonText, styles.buttonTextDisabled]}>No Ads Available</Text>
      ) : (
        <Text style={styles.buttonText}>
          Watch Ad for Credits
        </Text>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(169, 243, 255, 0.3)',
    backgroundColor: 'rgba(169, 243, 255, 0.1)',
    marginTop: 12,
  },
  buttonDisabled: {
    borderColor: 'rgba(255, 255, 255, 0.1)',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
  },
  buttonText: {
    color: '#98DDE4',
    fontSize: 14,
    fontWeight: '600',
  },
  buttonTextDisabled: {
    color: '#666',
  },
});
