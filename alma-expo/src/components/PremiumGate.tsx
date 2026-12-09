import React from 'react';
import { View, TouchableOpacity, Text, StyleSheet, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

export interface PremiumGateProps {
  feature: 'ask';
  onUpgrade: () => void;
  containerStyle?: ViewStyle;
}

/**
 * Premium gate overlay for photo-based features
 * Shows a paywall prompt for non-premium users
 */
export const PremiumGate: React.FC<PremiumGateProps> = ({
  feature,
  onUpgrade,
  containerStyle,
}) => {
  const getFeatureMessage = () => {
    switch (feature) {
      case 'ask':
        return {
          title: 'Ask is Premium for Photos',
          description: 'Unlock the Ask feature for photo sources to get instant answers about your study materials.',
          icon: 'star' as const,
        };
      default:
        return {
          title: 'Premium Feature',
          description: 'This feature requires a premium subscription.',
          icon: 'lock-closed' as const,
        };
    }
  };

  const { title, description, icon } = getFeatureMessage();

  return (
    <View style={[styles.container, containerStyle]}>
      <View style={styles.content}>
        <View style={styles.iconWrapper}>
          <Ionicons name={icon} size={48} color="#A9F3FF" />
        </View>

        <Text style={styles.title}>{title}</Text>
        <Text style={styles.description}>{description}</Text>

        <TouchableOpacity
          style={styles.upgradeButton}
          onPress={onUpgrade}
          activeOpacity={0.8}
        >
          <Ionicons name="crown" size={18} color="#000000" />
          <Text style={styles.upgradeButtonText}>Upgrade to Premium</Text>
        </TouchableOpacity>

        <View style={styles.benefitsList}>
          <View style={styles.benefitItem}>
            <Ionicons name="checkmark-circle" size={16} color="#98DDE4" />
            <Text style={styles.benefitText}>Ask questions about photos</Text>
          </View>
          <View style={styles.benefitItem}>
            <Ionicons name="checkmark-circle" size={16} color="#98DDE4" />
            <Text style={styles.benefitText}>Unlimited usage</Text>
          </View>
          <View style={styles.benefitItem}>
            <Ionicons name="checkmark-circle" size={16} color="#98DDE4" />
            <Text style={styles.benefitText}>Priority processing</Text>
          </View>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  content: {
    backgroundColor: 'rgba(20, 20, 25, 0.95)',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    maxWidth: 320,
  },
  iconWrapper: {
    width: 80,
    height: 80,
    borderRadius: 20,
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 12,
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    color: 'rgba(255, 255, 255, 0.7)',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  upgradeButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    paddingHorizontal: 24,
    backgroundColor: '#A9F3FF',
    borderRadius: 12,
    marginBottom: 20,
    width: '100%',
  },
  upgradeButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#000000',
    letterSpacing: 0.2,
  },
  benefitsList: {
    width: '100%',
    gap: 12,
  },
  benefitItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  benefitText: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.8)',
    fontWeight: '500',
  },
});
