import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Modal, TouchableOpacity } from 'react-native';
import { useUsageTracking } from '../contexts/UsageTrackingContext';
import { UsageIndicator } from './UsageIndicator';
import { RewardedAdRefill } from './RewardedAdRefill';

export const UsageDashboard: React.FC = () => {
  const { usage, loading } = useUsageTracking();
  const [showAdModal, setShowAdModal] = useState(false);

  if (loading || !usage) {
    return (
      <View style={styles.container}>
        <Text>Loading usage data...</Text>
      </View>
    );
  }

  const periodEnd = new Date(usage.periodEnd);
  const daysRemaining = Math.ceil((periodEnd.getTime() - Date.now()) / (1000 * 60 * 60 * 24));

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Usage & Limits</Text>
        <View style={styles.tierBadge}>
          <Text style={styles.tierText}>{usage.tier.toUpperCase()}</Text>
        </View>
      </View>

      <View style={styles.periodInfo}>
        <Text style={styles.periodText}>
          Current billing period ends in {daysRemaining} days
        </Text>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Monthly Limits</Text>

        <UsageIndicator
          feature="text_ask"
          onRefillPress={() => setShowAdModal(true)}
        />

        <UsageIndicator
          feature="photo_source"
          showRefillButton={false}
        />

        <UsageIndicator
          feature="podcast"
          showRefillButton={false}
        />

        <UsageIndicator
          feature="photo_ask"
          onRefillPress={() => setShowAdModal(true)}
        />
      </View>

      {usage.tier === 'free' && (
        <View style={styles.upgradeSection}>
          <Text style={styles.upgradeTitle}>Want Unlimited Access?</Text>
          <Text style={styles.upgradeText}>
            Upgrade to Pro for unlimited questions, photo sources, podcasts, and more!
          </Text>
          <TouchableOpacity style={styles.upgradeButton}>
            <Text style={styles.upgradeButtonText}>Upgrade to Pro</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.statsSection}>
        <Text style={styles.sectionTitle}>This Month</Text>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>Ads Watched</Text>
          <Text style={styles.statValue}>{usage.adImpressions}</Text>
        </View>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>Total Credits Earned</Text>
          <Text style={styles.statValue}>
            {usage.adImpressions * 5} credits
          </Text>
        </View>
      </View>

      <Modal
        visible={showAdModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowAdModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <TouchableOpacity
              style={styles.closeButton}
              onPress={() => setShowAdModal(false)}
            >
              <Text style={styles.closeButtonText}>✕</Text>
            </TouchableOpacity>

            <RewardedAdRefill
              onRefillComplete={() => setShowAdModal(false)}
              creditsToGrant={5}
            />
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F5F5',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5E5',
  },
  title: {
    fontSize: 24,
    fontWeight: 'bold',
  },
  tierBadge: {
    backgroundColor: '#007AFF',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  tierText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  periodInfo: {
    padding: 16,
    backgroundColor: '#FFF9E6',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E5E5',
  },
  periodText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
  },
  section: {
    backgroundColor: '#fff',
    padding: 20,
    marginTop: 16,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 16,
  },
  upgradeSection: {
    backgroundColor: '#fff',
    padding: 20,
    marginTop: 16,
    alignItems: 'center',
  },
  upgradeTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 8,
  },
  upgradeText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 16,
  },
  upgradeButton: {
    backgroundColor: '#34C759',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  upgradeButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  statsSection: {
    backgroundColor: '#fff',
    padding: 20,
    marginTop: 16,
    marginBottom: 20,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
  },
  statLabel: {
    fontSize: 14,
    color: '#666',
  },
  statValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    width: '90%',
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
  },
  closeButton: {
    position: 'absolute',
    top: 10,
    right: 10,
    zIndex: 1,
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#F0F0F0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: 18,
    color: '#666',
  },
});
