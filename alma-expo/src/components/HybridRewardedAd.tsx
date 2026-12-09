import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ActivityIndicator, Platform } from 'react-native';
import { RewardedAd, RewardedAdEventType, TestIds } from 'react-native-google-mobile-ads';
import { useHybridUsage } from '../contexts/HybridUsageContext';

// Use test ad unit IDs for development
const adUnitId = __DEV__
  ? TestIds.REWARDED
  : Platform.OS === 'ios'
    ? 'ca-app-pub-xxxxxxxxxxxxx/yyyyyyyyyy' // Replace with your iOS ad unit ID
    : 'ca-app-pub-xxxxxxxxxxxxx/yyyyyyyyyy'; // Replace with your Android ad unit ID

interface HybridRewardedAdProps {
  onRefillComplete?: () => void;
  creditsToGrant?: number;
}

export const HybridRewardedAd: React.FC<HybridRewardedAdProps> = ({
  onRefillComplete,
  creditsToGrant = 5,
}) => {
  const [ad, setAd] = useState<RewardedAd | null>(null);
  const [adLoaded, setAdLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const { watchAd } = useHybridUsage();

  useEffect(() => {
    const rewardedAd = RewardedAd.createForAdRequest(adUnitId, {
      requestNonPersonalizedAdsOnly: false,
    });

    const loadedListener = rewardedAd.addAdEventListener(RewardedAdEventType.LOADED, () => {
      setAdLoaded(true);
      setLoading(false);
    });

    const earnedListener = rewardedAd.addAdEventListener(
      RewardedAdEventType.EARNED_REWARD,
      async (reward) => {
        console.log('User earned reward:', reward);
        await handleRewardEarned();
      },
    );

    const failedListener = rewardedAd.addAdEventListener(
      RewardedAdEventType.FAILED_TO_LOAD,
      (error) => {
        console.error('Ad failed to load:', error);
        setLoading(false);
        Alert.alert('Error', 'Failed to load ad. Please try again later.');
      },
    );

    setAd(rewardedAd);
    setLoading(true);
    rewardedAd.load();

    return () => {
      loadedListener();
      earnedListener();
      failedListener();
    };
  }, []);

  const handleRewardEarned = async () => {
    try {
      // Use the hybrid usage context to add credits
      const success = await watchAd();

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
    if (ad && adLoaded) {
      try {
        await ad.show();
      } catch (error) {
        console.error('Error showing ad:', error);
        Alert.alert('Error', 'Failed to show ad. Please try again.');
      }
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.emoji}>💳</Text>
        <Text style={styles.title}>Out of Credits?</Text>
        <Text style={styles.description}>
          Watch a short ad to get {creditsToGrant} more credits instantly!
        </Text>

        <TouchableOpacity
          style={[styles.button, (!adLoaded || loading) && styles.buttonDisabled]}
          onPress={showAd}
          disabled={!adLoaded || loading}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.buttonText}>
              Watch Ad for {creditsToGrant} Credits
            </Text>
          )}
        </TouchableOpacity>

        {!adLoaded && !loading && (
          <Text style={styles.loadingText}>Loading ad...</Text>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    padding: 16,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  emoji: {
    fontSize: 48,
    marginBottom: 12,
  },
  title: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 8,
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 20,
  },
  button: {
    backgroundColor: '#34C759',
    borderRadius: 8,
    padding: 16,
    alignItems: 'center',
    width: '100%',
  },
  buttonDisabled: {
    backgroundColor: '#ccc',
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  loadingText: {
    textAlign: 'center',
    color: '#999',
    marginTop: 8,
    fontSize: 12,
  },
});
