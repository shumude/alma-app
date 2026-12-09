import React, { useEffect } from 'react';
import RevenueCatUI, { PAYWALL_RESULT } from 'react-native-purchases-ui';
import { useRevenueCat } from '../contexts/RevenueCatContext';

interface RevenueCatPaywallProps {
  visible: boolean;
  onClose: () => void;
  onPurchaseSuccess?: () => void;
}

/**
 * RevenueCat Paywall using official RevenueCat UI
 * Automatically shows configured paywall from RevenueCat dashboard
 */
export const RevenueCatPaywall: React.FC<RevenueCatPaywallProps> = ({
  visible,
  onClose,
  onPurchaseSuccess,
}) => {
  const { isPlus } = useRevenueCat();

  useEffect(() => {
    if (visible && !isPlus) {
      presentPaywall();
    }
  }, [visible, isPlus]);

  const presentPaywall = async () => {
    try {
      const result = await RevenueCatUI.presentPaywall();
      console.log('[RevenueCat Paywall] Result:', result);

      switch (result) {
        case PAYWALL_RESULT.PURCHASED:
        case PAYWALL_RESULT.RESTORED:
          console.log('[RevenueCat Paywall] Purchase/restore successful');
          onPurchaseSuccess?.();
          onClose();
          break;

        case PAYWALL_RESULT.CANCELLED:
          console.log('[RevenueCat Paywall] User cancelled');
          onClose();
          break;

        case PAYWALL_RESULT.ERROR:
          console.error('[RevenueCat Paywall] Error occurred');
          onClose();
          break;

        case PAYWALL_RESULT.NOT_PRESENTED:
          console.warn('[RevenueCat Paywall] Paywall not presented');
          onClose();
          break;
      }
    } catch (error) {
      console.error('[RevenueCat Paywall] Error presenting paywall:', error);
      onClose();
    }
  };

  // This component doesn't render anything - it uses imperative presentation
  return null;
};
