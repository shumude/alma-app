import React, { useState } from 'react';
import { View, Text, StyleSheet, ScrollView, Modal, TouchableOpacity } from 'react-native';
import { useHybridUsage, CREDIT_COSTS } from '../contexts/HybridUsageContext';
import { RewardedAdRefill } from './RewardedAdRefill';

export const HybridUsageDashboard: React.FC = () => {
  const { usage, loading } = useHybridUsage();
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

  const creditsPercentage = (usage.creditsBalance / usage.creditsLimit) * 100;
  const photosPercentage = ((usage.photoSourcesLimit - usage.photoSourcesUsed) / usage.photoSourcesLimit) * 100;
  const podcastsPercentage = ((usage.podcastsLimit - usage.podcastsGenerated) / usage.podcastsLimit) * 100;

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>Usage & Credits</Text>
        <View style={styles.tierBadge}>
          <Text style={styles.tierText}>{usage.tier.toUpperCase()}</Text>
        </View>
      </View>

      <View style={styles.periodInfo}>
        <Text style={styles.periodText}>
          Resets in {daysRemaining} days
        </Text>
      </View>

      {/* Credits Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>💳 Credits</Text>

        <View style={styles.creditCard}>
          <View style={styles.creditHeader}>
            <Text style={styles.creditBalance}>{usage.creditsBalance}</Text>
            <Text style={styles.creditLabel}>credits available</Text>
          </View>

          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${creditsPercentage}%`,
                  backgroundColor: creditsPercentage > 20 ? '#34C759' : '#FF3B30',
                },
              ]}
            />
          </View>

          <Text style={styles.creditSubtext}>
            {usage.creditsLimit} total this month
          </Text>
        </View>

        <View style={styles.creditCosts}>
          <Text style={styles.costTitle}>Credit Costs:</Text>
          <View style={styles.costRow}>
            <Text style={styles.costLabel}>❓ Text Question</Text>
            <Text style={styles.costValue}>{CREDIT_COSTS.text_ask} credit</Text>
          </View>
          <View style={styles.costRow}>
            <Text style={styles.costLabel}>🖼️ Photo Question</Text>
            <Text style={styles.costValue}>{CREDIT_COSTS.photo_ask} credits</Text>
          </View>
          <View style={styles.costRow}>
            <Text style={styles.costLabel}>📺 YouTube Import</Text>
            <Text style={styles.costValue}>{CREDIT_COSTS.youtube} credits</Text>
          </View>
        </View>

        {creditsPercentage < 20 && (
          <TouchableOpacity
            style={styles.refillButton}
            onPress={() => setShowAdModal(true)}
          >
            <Text style={styles.refillButtonText}>Watch Ad for 5 Credits</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* Specific Limits Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>📊 Monthly Limits</Text>

        {/* Photo Sources */}
        <View style={styles.limitItem}>
          <View style={styles.limitHeader}>
            <Text style={styles.limitLabel}>📸 Photo Sources</Text>
            <Text style={styles.limitCount}>
              {usage.photoSourcesLimit - usage.photoSourcesUsed} / {usage.photoSourcesLimit}
            </Text>
          </View>
          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${photosPercentage}%`,
                  backgroundColor: photosPercentage > 40 ? '#34C759' : '#FF9500',
                },
              ]}
            />
          </View>
        </View>

        {/* Podcasts */}
        <View style={styles.limitItem}>
          <View style={styles.limitHeader}>
            <Text style={styles.limitLabel}>🎙️ Podcasts</Text>
            <Text style={styles.limitCount}>
              {usage.podcastsLimit - usage.podcastsGenerated} / {usage.podcastsLimit}
            </Text>
          </View>
          <View style={styles.progressBar}>
            <View
              style={[
                styles.progressFill,
                {
                  width: `${podcastsPercentage}%`,
                  backgroundColor: podcastsPercentage > 40 ? '#34C759' : '#FF9500',
                },
              ]}
            />
          </View>
        </View>
      </View>

      {/* Stats Section */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>📈 This Month</Text>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>Ads Watched</Text>
          <Text style={styles.statValue}>{Math.floor(usage.creditsEarnedFromAds / 5)}</Text>
        </View>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>Credits Earned from Ads</Text>
          <Text style={styles.statValue}>{usage.creditsEarnedFromAds}</Text>
        </View>
      </View>

      {/* Upgrade Section */}
      {usage.tier === 'free' && (
        <View style={styles.upgradeSection}>
          <Text style={styles.upgradeTitle}>⭐ Upgrade to Pro</Text>
          <Text style={styles.upgradeText}>
            Get unlimited credits, photos, and podcasts!
          </Text>
          <TouchableOpacity style={styles.upgradeButton}>
            <Text style={styles.upgradeButtonText}>Upgrade Now</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Ad Modal */}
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
  creditCard: {
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 20,
    marginBottom: 16,
  },
  creditHeader: {
    alignItems: 'center',
    marginBottom: 16,
  },
  creditBalance: {
    fontSize: 48,
    fontWeight: 'bold',
    color: '#007AFF',
  },
  creditLabel: {
    fontSize: 14,
    color: '#666',
    marginTop: 4,
  },
  creditSubtext: {
    fontSize: 12,
    color: '#999',
    textAlign: 'center',
    marginTop: 8,
  },
  creditCosts: {
    backgroundColor: '#F8F9FA',
    borderRadius: 8,
    padding: 12,
    marginBottom: 12,
  },
  costTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    marginBottom: 8,
  },
  costRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  costLabel: {
    fontSize: 14,
    color: '#333',
  },
  costValue: {
    fontSize: 14,
    fontWeight: '600',
    color: '#007AFF',
  },
  refillButton: {
    backgroundColor: '#34C759',
    borderRadius: 8,
    padding: 16,
    alignItems: 'center',
  },
  refillButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  limitItem: {
    marginBottom: 16,
  },
  limitHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  limitLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
  },
  limitCount: {
    fontSize: 14,
    color: '#666',
  },
  progressBar: {
    height: 8,
    backgroundColor: '#E5E5E5',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 4,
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
  upgradeSection: {
    backgroundColor: '#fff',
    padding: 20,
    marginTop: 16,
    marginBottom: 20,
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
    backgroundColor: '#FFD700',
    paddingHorizontal: 24,
    paddingVertical: 12,
    borderRadius: 8,
  },
  upgradeButtonText: {
    color: '#000',
    fontSize: 16,
    fontWeight: '600',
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
