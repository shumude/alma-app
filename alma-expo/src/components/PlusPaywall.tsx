import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  ActivityIndicator,
  Modal,
  SafeAreaView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useRevenueCat } from '../contexts/RevenueCatContext';
import { PurchasesPackage } from 'react-native-purchases';

interface PlusPaywallProps {
  visible: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
}

export const PlusPaywall: React.FC<PlusPaywallProps> = ({
  visible,
  onClose,
  title = 'Upgrade to Plus',
  subtitle = 'Get unlimited access to all features',
}) => {
  const { offerings, isPlus, purchasePackage, restorePurchases, loading } = useRevenueCat();
  const [purchasing, setPurchasing] = useState(false);
  const [restoring, setRestoring] = useState(false);

  const handlePurchase = async (pkg: PurchasesPackage) => {
    setPurchasing(true);
    const success = await purchasePackage(pkg);
    setPurchasing(false);

    if (success) {
      onClose();
    }
  };

  const handleRestore = async () => {
    setRestoring(true);
    const success = await restorePurchases();
    setRestoring(false);

    if (success) {
      onClose();
    }
  };

  if (isPlus) {
    return null; // Don't show paywall if already Plus
  }

  const currentOffering = offerings;

  return (
    <Modal visible={visible} animationType="slide" presentationStyle="pageSheet">
      <SafeAreaView style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <Ionicons name="close" size={28} color="#FFFFFF" />
          </TouchableOpacity>
        </View>

        <ScrollView contentContainerStyle={styles.content}>
          {/* Crown Icon */}
          <View style={styles.iconContainer}>
            <View style={styles.crownBackground}>
              <Ionicons name="star" size={60} color="#A9F3FF" />
            </View>
          </View>

          {/* Title */}
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{subtitle}</Text>

          {/* Features List */}
          <View style={styles.featuresList}>
            {[
              { icon: 'infinite', text: 'Unlimited photo sources' },
              { icon: 'headset', text: 'Unlimited podcasts (all lengths)' },
              { icon: 'chatbubbles', text: 'Unlimited questions' },
              { icon: 'image', text: 'Unlimited photo questions' },
              { icon: 'logo-youtube', text: 'Unlimited YouTube imports' },
              { icon: 'flash-off', text: 'No ads' },
            ].map((feature, index) => (
              <View key={index} style={styles.featureItem}>
                <View style={styles.featureIconContainer}>
                  <Ionicons name={feature.icon as any} size={22} color="#A9F3FF" />
                </View>
                <Text style={styles.featureText}>{feature.text}</Text>
              </View>
            ))}
          </View>

          {/* Pricing Options */}
          {loading ? (
            <ActivityIndicator size="large" color="#A9F3FF" style={styles.loader} />
          ) : currentOffering ? (
            <View style={styles.pricingContainer}>
              {currentOffering.availablePackages.map((pkg) => {
                const isMonthly = pkg.packageType === 'MONTHLY';
                const price = pkg.product.priceString;

                return (
                  <TouchableOpacity
                    key={pkg.identifier}
                    style={[styles.priceButton, !isMonthly && styles.priceButtonAnnual]}
                    onPress={() => handlePurchase(pkg)}
                    disabled={purchasing}
                  >
                    {!isMonthly && (
                      <View style={styles.bestValueBadge}>
                        <Text style={styles.bestValueText}>BEST VALUE</Text>
                      </View>
                    )}
                    <Text style={styles.priceTitle}>
                      {isMonthly ? 'Monthly' : 'Annual'}
                    </Text>
                    <Text style={styles.priceAmount}>{price}</Text>
                    {!isMonthly && (
                      <Text style={styles.priceDetail}>
                        {/* Calculate monthly price for annual */}
                        ~{(parseFloat(pkg.product.price) / 12).toFixed(2)}/month
                      </Text>
                    )}
                    {purchasing && (
                      <ActivityIndicator color="#000000" style={styles.buttonLoader} />
                    )}
                  </TouchableOpacity>
                );
              })}
            </View>
          ) : (
            <Text style={styles.errorText}>
              Unable to load subscription options. Please try again later.
            </Text>
          )}

          {/* Restore Purchases */}
          <TouchableOpacity
            onPress={handleRestore}
            disabled={restoring}
            style={styles.restoreButton}
          >
            {restoring ? (
              <ActivityIndicator color="#A9F3FF" />
            ) : (
              <Text style={styles.restoreText}>Restore Purchases</Text>
            )}
          </TouchableOpacity>

          {/* Fine Print */}
          <Text style={styles.finePrint}>
            Subscription automatically renews unless auto-renew is turned off at least 24 hours
            before the end of the current period. Cancel anytime in Settings.
          </Text>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0A0A0F',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  closeButton: {
    padding: 8,
  },
  content: {
    paddingHorizontal: 24,
    paddingBottom: 40,
  },
  iconContainer: {
    alignItems: 'center',
    marginBottom: 24,
  },
  crownBackground: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: 'rgba(169, 243, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: 'rgba(169, 243, 255, 0.3)',
  },
  title: {
    fontSize: 32,
    fontWeight: '700',
    color: '#FFFFFF',
    textAlign: 'center',
    marginBottom: 12,
  },
  subtitle: {
    fontSize: 16,
    color: 'rgba(255, 255, 255, 0.7)',
    textAlign: 'center',
    marginBottom: 40,
  },
  featuresList: {
    marginBottom: 40,
  },
  featureItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 20,
  },
  featureIconContainer: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(169, 243, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
  },
  featureText: {
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: '500',
    flex: 1,
  },
  loader: {
    marginVertical: 40,
  },
  pricingContainer: {
    gap: 16,
    marginBottom: 24,
  },
  priceButton: {
    backgroundColor: 'rgba(169, 243, 255, 0.1)',
    borderRadius: 16,
    padding: 20,
    borderWidth: 2,
    borderColor: 'rgba(169, 243, 255, 0.3)',
    position: 'relative',
  },
  priceButtonAnnual: {
    backgroundColor: '#A9F3FF',
    borderColor: '#A9F3FF',
  },
  bestValueBadge: {
    position: 'absolute',
    top: -12,
    right: 20,
    backgroundColor: '#000000',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  bestValueText: {
    color: '#A9F3FF',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  priceTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  priceAmount: {
    fontSize: 28,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  priceDetail: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    marginTop: 4,
  },
  buttonLoader: {
    position: 'absolute',
    right: 20,
    top: '50%',
    transform: [{ translateY: -10 }],
  },
  errorText: {
    color: 'rgba(255, 255, 255, 0.7)',
    textAlign: 'center',
    fontSize: 14,
    marginVertical: 20,
  },
  restoreButton: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  restoreText: {
    color: '#A9F3FF',
    fontSize: 15,
    fontWeight: '600',
  },
  finePrint: {
    color: 'rgba(255, 255, 255, 0.5)',
    fontSize: 11,
    textAlign: 'center',
    marginTop: 20,
    lineHeight: 16,
  },
});
