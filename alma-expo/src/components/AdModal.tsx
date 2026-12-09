import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  ActivityIndicator,
  Platform,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { RewardedAd, RewardedAdEventType, AdEventType, TestIds } from 'react-native-google-mobile-ads';
import { useUsageTracking } from '../contexts/UsageTrackingContext';
import { CREDITS_PER_AD } from '../config/credits';
import { useNavigation } from '@react-navigation/native';
import { RevenueCatPaywall } from './RevenueCatPaywall';

// Production ad unit IDs
const adUnitId = Platform.OS === 'ios'
  ? process.env.EXPO_PUBLIC_ADMOB_IOS_REWARDED_UNIT_ID || TestIds.REWARDED
  : 'ca-app-pub-xxxxxxxxxxxxx/yyyyyyyyyy'; // Android ad unit (add when ready)

interface AdModalProps {
  visible: boolean;
  onClose: () => void;
  onAdWatched?: () => void;
  onUpgradePress?: () => void;
  title?: string;
  message?: string;
}

export const AdModal: React.FC<AdModalProps> = ({
  visible,
  onClose,
  onAdWatched,
  onUpgradePress,
  title = 'Out of Credits',
  message = 'Watch a short ad to earn more credits, or upgrade to Plus for unlimited usage',
}) => {
  const [ad, setAd] = useState<RewardedAd | null>(null);
  const [adLoaded, setAdLoaded] = useState(false);
  const [loading, setLoading] = useState(false);
  const [showingAd, setShowingAd] = useState(false);
  const [adFailed, setAdFailed] = useState(false);
  const [showPaywall, setShowPaywall] = useState(false);
  const { watchAd } = useUsageTracking();
  const navigation = useNavigation();

  useEffect(() => {
    if (!visible) return;

    const rewardedAd = RewardedAd.createForAdRequest(adUnitId, {
      requestNonPersonalizedAdsOnly: false,
    });

    const loadedListener = rewardedAd.addAdEventListener(RewardedAdEventType.LOADED, () => {
      console.log('[AdModal] Ad loaded successfully');
      setAdLoaded(true);
      setLoading(false);
    });

    const earnedListener = rewardedAd.addAdEventListener(
      RewardedAdEventType.EARNED_REWARD,
      async (reward) => {
        console.log('[AdModal] User earned reward:', reward);
        await handleRewardEarned();
      },
    );

    const errorListener = rewardedAd.addAdEventListener(
      AdEventType.ERROR,
      (error) => {
        console.error('[AdModal] Ad error:', error);
        setLoading(false);
        setAdLoaded(false);
        setAdFailed(true);
      },
    );

    setAd(rewardedAd);
    setLoading(true);
    rewardedAd.load();

    return () => {
      loadedListener();
      earnedListener();
      errorListener();
    };
  }, [visible]);

  const handleRewardEarned = async () => {
    try {
      console.log('[AdModal] Granting credits to user');

      // Reset showing state now that ad is done
      setShowingAd(false);

      // Grant credits using the watchAd function
      const success = await watchAd(CREDITS_PER_AD);

      if (!success) {
        Alert.alert('Error', 'Failed to grant credits. Please try again.');
        return;
      }

      Alert.alert(
        'Credits Added!',
        `You've received ${CREDITS_PER_AD} credits!`,
        [
          {
            text: 'OK',
            onPress: () => {
              // Call onAdWatched which will handle closing and retry
              onAdWatched?.();
            },
          },
        ],
      );
    } catch (error) {
      console.error('[AdModal] Error granting reward:', error);
      setShowingAd(false);
      Alert.alert('Error', 'Failed to grant credits. Please contact support.');
    }
  };

  const showAd = async () => {
    if (ad && adLoaded && !showingAd) {
      try {
        setShowingAd(true);
        await ad.show();
      } catch (error) {
        console.error('[AdModal] Error showing ad:', error);
        setShowingAd(false);
        Alert.alert('Error', 'Failed to show ad. Please try again.');
      }
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.overlay}>
        <View style={styles.modal}>
          {/* Close Button */}
          <TouchableOpacity
            style={styles.closeButton}
            onPress={onClose}
            hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          >
            <Ionicons name="close" size={24} color="#999" />
          </TouchableOpacity>

          {/* Icon */}
          <View style={styles.iconContainer}>
            <Ionicons name="diamond-outline" size={48} color="#98DDE4" />
          </View>

          {/* Content */}
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.message}>{message}</Text>

          {/* Upgrade to Plus Button */}
          <TouchableOpacity
            style={styles.plusButton}
            onPress={() => {
              setShowPaywall(true);
            }}
          >
            <Ionicons name="arrow-up-circle-outline" size={20} color="#000" />
            <Text style={styles.plusButtonText}>
              Upgrade to Plus
            </Text>
          </TouchableOpacity>

          {/* Divider */}
          <View style={styles.divider}>
            <View style={styles.dividerLine} />
            <Text style={styles.dividerText}>or</Text>
            <View style={styles.dividerLine} />
          </View>

          {/* Watch Ad Button */}
          <TouchableOpacity
            style={[styles.watchButton, (!adLoaded || loading || showingAd) && styles.watchButtonDisabled]}
            onPress={showAd}
            disabled={!adLoaded || loading || showingAd}
          >
            {loading || showingAd ? (
              <ActivityIndicator color="#98DDE4" />
            ) : (
              <>
                <Ionicons name="videocam-outline" size={18} color={adFailed ? "#666" : "#98DDE4"} />
                <Text style={[styles.watchButtonText, adFailed && styles.watchButtonTextDisabled]}>
                  {adFailed ? 'No Ads Available' : 'Watch Ad for Credits'}
                </Text>
              </>
            )}
          </TouchableOpacity>

          {/* Cancel Button */}
          <TouchableOpacity
            style={styles.cancelButton}
            onPress={onClose}
          >
            <Text style={styles.cancelButtonText}>Not Now</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* RevenueCat Paywall */}
      <RevenueCatPaywall
        visible={showPaywall}
        onClose={() => setShowPaywall(false)}
        onPurchaseSuccess={() => {
          setShowPaywall(false);
          onClose();
          onAdWatched?.();
        }}
      />
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modal: {
    backgroundColor: '#1a1a1c',
    borderRadius: 16,
    padding: 24,
    width: '85%',
    maxWidth: 320,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.15,
    shadowRadius: 20,
    elevation: 5,
  },
  closeButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 1,
    padding: 4,
  },
  iconContainer: {
    marginBottom: 12,
    marginTop: 4,
  },
  title: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 8,
    textAlign: 'center',
  },
  message: {
    fontSize: 14,
    color: '#B0B0B0',
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 20,
  },
  plusButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#A9F3FF',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 20,
    width: '100%',
    marginBottom: 16,
  },
  plusButtonText: {
    color: '#000',
    fontSize: 16,
    fontWeight: '700',
  },
  divider: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginBottom: 16,
  },
  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
  },
  dividerText: {
    color: '#666',
    fontSize: 12,
    marginHorizontal: 12,
    fontWeight: '500',
  },
  watchButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderRadius: 10,
    paddingVertical: 12,
    paddingHorizontal: 20,
    width: '100%',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
  },
  watchButtonDisabled: {
    backgroundColor: 'rgba(152, 221, 228, 0.05)',
    borderColor: 'rgba(152, 221, 228, 0.1)',
  },
  watchButtonText: {
    color: '#98DDE4',
    fontSize: 14,
    fontWeight: '600',
  },
  watchButtonTextDisabled: {
    color: '#666',
  },
  cancelButton: {
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  cancelButtonText: {
    color: '#666',
    fontSize: 14,
    fontWeight: '500',
  },
});
