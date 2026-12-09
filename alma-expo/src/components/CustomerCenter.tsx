import React, { useEffect } from 'react';
import RevenueCatUI from 'react-native-purchases-ui';

interface CustomerCenterProps {
  visible: boolean;
  onClose: () => void;
}

/**
 * RevenueCat Customer Center
 * Shows subscription management UI (manage subscription, restore purchases, contact support)
 */
export const CustomerCenter: React.FC<CustomerCenterProps> = ({ visible, onClose }) => {
  useEffect(() => {
    if (visible) {
      presentCustomerCenter();
    }
  }, [visible]);

  const presentCustomerCenter = async () => {
    try {
      await RevenueCatUI.presentCustomerCenter();
      console.log('[Customer Center] Dismissed');
      onClose();
    } catch (error) {
      console.error('[Customer Center] Error presenting:', error);
      onClose();
    }
  };

  // This component doesn't render anything - it uses imperative presentation
  return null;
};
