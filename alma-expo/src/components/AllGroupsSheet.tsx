import React, { useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
} from 'react-native-reanimated';
import { BlurView } from 'expo-blur';
import { Group } from '../types';

interface AllGroupsSheetProps {
  visible: boolean;
  groups: Partial<Group>[];
  selectedGroupId: string | null;
  onClose: () => void;
  onSelect: (groupId: string | null) => void;
  onEditGroup?: (group: Partial<Group>) => void;
  onDeleteGroup?: (groupId: string) => void;
}

export const AllGroupsSheet: React.FC<AllGroupsSheetProps> = ({
  visible,
  groups,
  selectedGroupId,
  onClose,
  onSelect,
  onEditGroup,
  onDeleteGroup,
}) => {
  const opacity = useSharedValue(0);
  const translateY = useSharedValue(300);

  useEffect(() => {
    if (visible) {
      opacity.value = withTiming(1, { duration: 200 });
      translateY.value = withTiming(0, { duration: 250 });
    } else {
      opacity.value = withTiming(0, { duration: 150 });
      translateY.value = withTiming(300, { duration: 150 });
    }
  }, [visible]);

  const animatedOverlayStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
  }));

  const animatedSheetStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const handleSelect = (groupId: string | null) => {
    onSelect(groupId);
    onClose();
  };

  if (!visible) return null;

  const sortedGroups = [...groups].sort((a, b) => {
    // Sort by order_index, then by name
    const aOrder = a.order_index ?? 999;
    const bOrder = b.order_index ?? 999;

    if (aOrder !== bOrder) {
      return aOrder - bOrder;
    }

    return (a.name || '').localeCompare(b.name || '');
  });

  return (
    <Modal
      transparent
      visible={visible}
      animationType="none"
      onRequestClose={onClose}
    >
      <Animated.View style={[styles.overlay, animatedOverlayStyle]}>
        <TouchableOpacity
          style={styles.backdrop}
          activeOpacity={1}
          onPress={onClose}
        />
      </Animated.View>

      <Animated.View style={[styles.sheet, animatedSheetStyle]}>
        <BlurView intensity={25} tint="dark" style={styles.blurContainer}>
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>All Groups</Text>
            <TouchableOpacity
              onPress={onClose}
              hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
            >
              <Ionicons name="close" size={24} color="rgba(255, 255, 255, 0.6)" />
            </TouchableOpacity>
          </View>

          <ScrollView
            style={styles.content}
            showsVerticalScrollIndicator={false}
            scrollEnabled={true}
          >
            {/* All Sources Option */}
            <TouchableOpacity
              style={[
                styles.groupOption,
                selectedGroupId === null && styles.groupOptionSelected,
              ]}
              onPress={() => handleSelect(null)}
              activeOpacity={0.7}
            >
              <View style={styles.iconWrapper}>
                <Ionicons name="sparkles" size={20} color="#98DDE4" />
              </View>
              <View style={styles.groupInfo}>
                <Text style={styles.groupName}>All Sources</Text>
                <Text style={styles.groupCount}>{groups.length} groups</Text>
              </View>
              {selectedGroupId === null && (
                <View style={styles.checkmark}>
                  <Ionicons name="checkmark-circle" size={24} color="#98DDE4" />
                </View>
              )}
            </TouchableOpacity>

            {/* Divider before group list */}
            {sortedGroups.length > 0 && <View style={styles.divider} />}

            {/* Group Options */}
            {sortedGroups.map((group, index) => {
              const isSelected = selectedGroupId === group.id;
              const groupColor = group.color || '#98DDE4';

              return (
                <View key={group.id || `group-${index}`}>
                  <View style={[styles.groupOption, isSelected && styles.groupOptionSelected]}>
                    <TouchableOpacity
                      style={styles.groupOptionContent}
                      onPress={() => handleSelect(group.id || null)}
                      activeOpacity={0.7}
                    >
                      <View
                        style={[
                          styles.iconWrapper,
                          { borderColor: `${groupColor}30` },
                        ]}
                      >
                        <View
                          style={[
                            styles.iconBox,
                            { backgroundColor: `${groupColor}15` },
                          ]}
                        >
                          <Text style={styles.iconEmoji}>{group.emoji || '📁'}</Text>
                        </View>
                      </View>
                      <View style={styles.groupInfo}>
                        <Text style={styles.groupName}>{group.name}</Text>
                      </View>
                      {isSelected && (
                        <View style={styles.checkmark}>
                          <Ionicons name="checkmark-circle" size={24} color={groupColor} />
                        </View>
                      )}
                    </TouchableOpacity>

                    {/* Action Buttons */}
                    <View style={styles.actionButtons}>
                      {onEditGroup && (
                        <TouchableOpacity
                          style={styles.actionButton}
                          onPress={() => onEditGroup(group)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name="pencil" size={16} color="#98DDE4" />
                        </TouchableOpacity>
                      )}
                      {onDeleteGroup && (
                        <TouchableOpacity
                          style={styles.actionButton}
                          onPress={() => onDeleteGroup(group.id!)}
                          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                        >
                          <Ionicons name="trash-outline" size={16} color="#FF6B6B" />
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                </View>
              );
            })}

            <View style={{ height: 20 }} />
          </ScrollView>
        </BlurView>
      </Animated.View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  backdrop: {
    flex: 1,
  },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: 'rgba(10, 10, 10, 0.9)',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '75%',
    borderTopWidth: 1,
    borderTopColor: 'rgba(152, 221, 228, 0.15)',
  },
  blurContainer: {
    flex: 1,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 18,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(152, 221, 228, 0.1)',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  content: {
    flex: 1,
  },
  groupOption: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 14,
    justifyContent: 'space-between',
  },
  groupOptionSelected: {
    backgroundColor: 'rgba(152, 221, 228, 0.08)',
  },
  groupOptionContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  actionButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 8,
  },
  actionButton: {
    padding: 6,
  },
  iconWrapper: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 8,
    marginRight: 14,
  },
  iconBox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconEmoji: {
    fontSize: 16,
    fontWeight: '600',
  },
  groupInfo: {
    flex: 1,
  },
  groupName: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  groupCount: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  pinnedLabel: {
    fontSize: 11,
    color: '#98DDE4',
    marginTop: 2,
  },
  checkmark: {
    marginLeft: 12,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    marginVertical: 8,
  },
});
