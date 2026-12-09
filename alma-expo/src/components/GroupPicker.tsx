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

interface GroupPickerProps {
  visible: boolean;
  groups: Partial<Group>[];
  currentGroupId?: string;
  onClose: () => void;
  onSelect: (groupId: string | null) => void; // null for ungrouped
}

export const GroupPicker: React.FC<GroupPickerProps> = ({
  visible,
  groups,
  currentGroupId,
  onClose,
  onSelect,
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
            <Text style={styles.headerTitle}>Move to Group</Text>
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
            {/* Ungrouped Option */}
            <TouchableOpacity
              style={[
                styles.groupOption,
                currentGroupId === undefined && styles.groupOptionSelected,
              ]}
              onPress={() => handleSelect(null)}
              activeOpacity={0.7}
            >
              <View style={[styles.iconWrapper, { borderColor: 'rgba(152, 221, 228, 0.3)' }]}>
                <View style={[styles.iconBox, { backgroundColor: 'rgba(152, 221, 228, 0.15)' }]}>
                  <Ionicons name="folder-outline" size={20} color="#98DDE4" />
                </View>
              </View>
              <View style={styles.groupInfo}>
                <Text style={styles.groupName}>Ungrouped</Text>
                <Text style={styles.groupDesc}>No specific group</Text>
              </View>
              {currentGroupId === undefined && (
                <View style={styles.checkmark}>
                  <Ionicons name="checkmark-circle" size={24} color="#98DDE4" />
                </View>
              )}
            </TouchableOpacity>

            {/* Group Options */}
            {groups.length > 0 && (
              <>
                <View style={styles.divider} />
                {groups.map((group) => (
                  <TouchableOpacity
                    key={group.id}
                    style={[
                      styles.groupOption,
                      currentGroupId === group.id && styles.groupOptionSelected,
                    ]}
                    onPress={() => handleSelect(group.id!)}
                    activeOpacity={0.7}
                  >
                    <View
                      style={[
                        styles.iconWrapper,
                        { borderColor: `${group.color || '#98DDE4'}30` },
                      ]}
                    >
                      <View
                        style={[
                          styles.iconBox,
                          { backgroundColor: `${group.color || '#98DDE4'}15` },
                        ]}
                      >
                        <Text style={styles.iconEmoji}>{group.emoji || '📁'}</Text>
                      </View>
                    </View>
                    <View style={styles.groupInfo}>
                      <Text style={styles.groupName}>{group.name}</Text>
                    </View>
                    {currentGroupId === group.id && (
                      <View style={styles.checkmark}>
                        <Ionicons name="checkmark-circle" size={24} color="#98DDE4" />
                      </View>
                    )}
                  </TouchableOpacity>
                ))}
              </>
            )}

            {/* Empty State */}
            {groups.length === 0 && (
              <View style={styles.emptyState}>
                <Ionicons name="folder-open-outline" size={48} color="rgba(255, 255, 255, 0.2)" />
                <Text style={styles.emptyStateText}>No groups yet</Text>
                <Text style={styles.emptyStateSubtext}>
                  Create a group to organize your sources
                </Text>
              </View>
            )}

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
    paddingVertical: 16,
  },
  groupOptionSelected: {
    backgroundColor: 'rgba(152, 221, 228, 0.08)',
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
  groupDesc: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
  },
  checkmark: {
    marginLeft: 12,
  },
  divider: {
    height: 1,
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    marginVertical: 8,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 64,
  },
  emptyStateText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginTop: 16,
  },
  emptyStateSubtext: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.5)',
    marginTop: 6,
    textAlign: 'center',
  },
});
