import React from 'react';
import {
  View,
  TouchableOpacity,
  Text,
  StyleSheet,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { Group } from '../types';

interface GroupSelectorProps {
  groups: Partial<Group>[];
  selectedGroupId?: string; // undefined = ungrouped
  onSelect: (groupId: string | undefined) => void;
  onCreateGroup?: () => void;
}

export const GroupSelector: React.FC<GroupSelectorProps> = ({
  groups,
  selectedGroupId,
  onSelect,
  onCreateGroup,
}) => {
  const getGroupDisplay = (group?: Partial<Group>) => {
    if (group?.emoji) return { type: 'emoji', value: group.emoji };
    return { type: 'folder' };
  };

  return (
    <BlurView intensity={15} tint="dark" style={styles.container}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.content}
        scrollEventThrottle={16}
      >
        {/* Ungrouped Option */}
        <TouchableOpacity
          style={[
            styles.pill,
            selectedGroupId === undefined && styles.pillActive,
          ]}
          onPress={() => onSelect(undefined)}
          activeOpacity={0.7}
        >
          <View style={[styles.dot, { backgroundColor: '#8E8E93' }]} />
          <Text
            style={[
              styles.pillText,
              selectedGroupId === undefined && styles.pillTextActive,
            ]}
          >
            Ungrouped
          </Text>
        </TouchableOpacity>

        {/* Group Pills */}
        {groups.map((group) => {
          const groupColor = group.color || '#98DDE4';
          const isSelected = selectedGroupId === group.id;

          return (
            <TouchableOpacity
              key={group.id}
              style={[
                styles.pill,
                isSelected && styles.pillActive,
              ]}
              onPress={() => onSelect(group.id)}
              activeOpacity={0.7}
            >
              <View style={[styles.dot, { backgroundColor: groupColor }]} />
              <Text
                style={[
                  styles.pillText,
                  isSelected && styles.pillTextActive,
                ]}
                numberOfLines={1}
              >
                {group.name}
              </Text>
            </TouchableOpacity>
          );
        })}

        {/* Create Group Button */}
        {onCreateGroup && (
          <TouchableOpacity
            style={[styles.pill, styles.createPill]}
            onPress={onCreateGroup}
            activeOpacity={0.7}
          >
            <Ionicons name="add-circle-outline" size={16} color="#98DDE4" />
            <Text style={styles.createPillText}>New</Text>
          </TouchableOpacity>
        )}
      </ScrollView>
    </BlurView>
  );
};

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(152, 221, 228, 0.1)',
    overflow: 'hidden',
    marginBottom: 12,
  },
  content: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  pill: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  pillActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderColor: 'rgba(152, 221, 228, 0.4)',
  },
  pillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  pillTextActive: {
    color: '#98DDE4',
  },
  createPill: {
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    borderColor: 'rgba(152, 221, 228, 0.3)',
    paddingHorizontal: 10,
    gap: 6,
  },
  createPillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#98DDE4',
    letterSpacing: 0.2,
  },
});
