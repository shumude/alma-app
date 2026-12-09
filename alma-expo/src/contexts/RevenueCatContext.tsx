import React, { createContext, useContext, useState, useEffect } from 'react';
import Purchases, {
  CustomerInfo,
  PurchasesOffering,
  PurchasesPackage,
  LOG_LEVEL
} from 'react-native-purchases';
import { Platform, Alert } from 'react-native';
import { supabase } from '../config/supabase';

interface RevenueCatContextType {
  customerInfo: CustomerInfo | null;
  offerings: PurchasesOffering | null;
  isPlus: boolean;
  loading: boolean;
  purchasePackage: (pkg: PurchasesPackage) => Promise<boolean>;
  restorePurchases: () => Promise<boolean>;
}

const RevenueCatContext = createContext<RevenueCatContextType | undefined>(undefined);

// RevenueCat API keys from environment variables
const REVENUE_CAT_API_KEY = Platform.select({
  ios: process.env.EXPO_PUBLIC_REVENUECAT_IOS_KEY || '',
  android: process.env.EXPO_PUBLIC_REVENUECAT_ANDROID_KEY || '',
});

export const RevenueCatProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [customerInfo, setCustomerInfo] = useState<CustomerInfo | null>(null);
  const [offerings, setOfferings] = useState<PurchasesOffering | null>(null);
  const [isPlus, setIsPlus] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    initializePurchases();
  }, []);

  const initializePurchases = async () => {
    try {
      if (!REVENUE_CAT_API_KEY) {
        console.error('[RevenueCat] API key not configured');
        setLoading(false);
        return;
      }

      // Configure RevenueCat
      if (__DEV__) {
        Purchases.setLogLevel(LOG_LEVEL.DEBUG);
      }

      await Purchases.configure({ apiKey: REVENUE_CAT_API_KEY });
      console.log('[RevenueCat] SDK configured');

      // Get user ID from Supabase
      const { data: { user } } = await supabase.auth.getUser();
      if (user) {
        // Set user ID in RevenueCat for cross-platform tracking
        await Purchases.logIn(user.id);
        console.log('[RevenueCat] User logged in:', user.id);
      }

      // Fetch customer info
      const info = await Purchases.getCustomerInfo();
      setCustomerInfo(info);
      updatePlusStatus(info);

      // Fetch available offerings
      const availableOfferings = await Purchases.getOfferings();
      if (availableOfferings.current) {
        setOfferings(availableOfferings.current);
        console.log('[RevenueCat] Offerings loaded:', availableOfferings.current.identifier);
      }

      // Listen for purchase updates
      Purchases.addCustomerInfoUpdateListener((info) => {
        console.log('[RevenueCat] Customer info updated');
        setCustomerInfo(info);
        updatePlusStatus(info);
      });

    } catch (error) {
      console.error('[RevenueCat] Initialization error:', error);
    } finally {
      setLoading(false);
    }
  };

  const updatePlusStatus = async (info: CustomerInfo) => {
    // Check if user has active Plus entitlement
    console.log('[RevenueCat] Active entitlements:', Object.keys(info.entitlements.active));
    console.log('[RevenueCat] All entitlements:', info.entitlements);

    const hasPlus = info.entitlements.active['Alma-Plus'] !== undefined;
    console.log('[RevenueCat] Has Plus entitlement:', hasPlus);
    setIsPlus(hasPlus);

    // Sync with Supabase
    if (hasPlus) {
      await syncPlusToSupabase();
    } else {
      console.log('[RevenueCat] No Plus entitlement found - user is free tier');
    }
  };

  const syncPlusToSupabase = async () => {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // Note: Tier updates are now handled server-side via RevenueCat webhook
      // The webhook updates user_usage_tracking when purchases are verified
      // We just log here for debugging purposes
      console.log('[RevenueCat] Plus entitlement detected - tier will be synced via webhook');
    } catch (error) {
      console.error('[RevenueCat] Error in sync check:', error);
    }
  };

  const purchasePackage = async (pkg: PurchasesPackage): Promise<boolean> => {
    try {
      console.log('[RevenueCat] Purchasing package:', pkg.identifier);

      const { customerInfo: info } = await Purchases.purchasePackage(pkg);

      setCustomerInfo(info);
      await updatePlusStatus(info);

      Alert.alert(
        'Welcome to Plus! 🎉',
        'You now have unlimited access to all features.',
        [{ text: 'OK' }]
      );

      return true;
    } catch (error: any) {
      if (error.userCancelled) {
        console.log('[RevenueCat] Purchase cancelled by user');
        return false;
      }

      console.error('[RevenueCat] Purchase error:', error);
      Alert.alert(
        'Purchase Failed',
        'Unable to complete purchase. Please try again.',
        [{ text: 'OK' }]
      );
      return false;
    }
  };

  const restorePurchases = async (): Promise<boolean> => {
    try {
      console.log('[RevenueCat] Restoring purchases');

      const info = await Purchases.restorePurchases();
      setCustomerInfo(info);
      await updatePlusStatus(info);

      if (info.entitlements.active['Alma-Plus']) {
        Alert.alert(
          'Purchases Restored',
          'Your Plus subscription has been restored!',
          [{ text: 'OK' }]
        );
        return true;
      } else {
        Alert.alert(
          'No Purchases Found',
          'No active subscriptions were found.',
          [{ text: 'OK' }]
        );
        return false;
      }
    } catch (error) {
      console.error('[RevenueCat] Restore error:', error);
      Alert.alert(
        'Restore Failed',
        'Unable to restore purchases. Please try again.',
        [{ text: 'OK' }]
      );
      return false;
    }
  };

  return (
    <RevenueCatContext.Provider
      value={{
        customerInfo,
        offerings,
        isPlus,
        loading,
        purchasePackage,
        restorePurchases,
      }}
    >
      {children}
    </RevenueCatContext.Provider>
  );
};

export const useRevenueCat = () => {
  const context = useContext(RevenueCatContext);
  if (context === undefined) {
    throw new Error('useRevenueCat must be used within a RevenueCatProvider');
  }
  return context;
};
