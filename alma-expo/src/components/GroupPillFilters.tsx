import React, { useMemo, useState } from 'react';
import { View, TouchableOpacity, Text, StyleSheet, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Group } from '../types';
import { BlurView } from 'expo-blur';

interface GroupPillFiltersProps {
  groups: Partial<Group>[];
  selectedGroupId: string | null; // null for "All"
  onSelectGroup: (groupId: string | null) => void;
  maxVisiblePills?: number; // Default 3 groups visible before +N pill
}

export const GroupPillFilters: React.FC<GroupPillFiltersProps> = ({
  groups,
  selectedGroupId,
  onSelectGroup,
  maxVisiblePills = 3,
}) => {
  const [isExpanded, setIsExpanded] = useState(false);

  // Sort groups: pinned groups first, then by priority
  const sortedGroups = useMemo(() => {
    return [...groups].sort((a, b) => {
      const aPinned = a.is_pinned ? 1 : 0;
      const bPinned = b.is_pinned ? 1 : 0;

      if (bPinned !== aPinned) {
        return bPinned - aPinned;
      }

      // If both pinned or both unpinned, sort by priority
      const aPriority = a.priority || 999;
      const bPriority = b.priority || 999;
      return aPriority - bPriority;
    });
  }, [groups]);

  const visibleGroups = isExpanded ? sortedGroups : sortedGroups.slice(0, maxVisiblePills);
  const hiddenGroupCount = Math.max(0, sortedGroups.length - maxVisiblePills);
  const hasMoreGroups = hiddenGroupCount > 0;

  const getGroupColor = (color?: string) => color || '#98DDE4';

  const ungroupedPillId = '__ungrouped__'; // Special ID for ungrouped filter
  const isUngroupedSelected = selectedGroupId === ungroupedPillId;

  return (
    <BlurView intensity={15} tint="dark" style={styles.container}>
      <View style={styles.content}>
        {/* All Sources Pill */}
        <TouchableOpacity
          style={[styles.pill, selectedGroupId === null && styles.pillActive]}
          onPress={() => onSelectGroup(null)}
          activeOpacity={0.7}
        >
          <Text
            style={[styles.pillText, selectedGroupId === null && styles.pillTextActive]}
          >
            All
          </Text>
        </TouchableOpacity>

        {/* Group Pills */}
        {visibleGroups.map((group) => {
          const groupColor = getGroupColor(group.color);
          const isSelected = selectedGroupId === group.id;

          return (
            <TouchableOpacity
              key={group.id}
              style={[
                styles.pill,
                isSelected && styles.pillActive,
              ]}
              onPress={() => onSelectGroup(group.id || null)}
              activeOpacity={0.7}
            >
              <View
                style={[
                  styles.pillDot,
                  { backgroundColor: groupColor },
                ]}
              />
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

        {/* Ungrouped Pill - Filter to ungrouped items */}
        <TouchableOpacity
          style={[
            styles.pill,
            isUngroupedSelected && styles.pillActive,
          ]}
          onPress={() => onSelectGroup(ungroupedPillId)}
          activeOpacity={0.7}
        >
          <View
            style={[
              styles.pillDot,
              { backgroundColor: '#8E8E93' },
            ]}
          />
          <Text
            style={[
              styles.pillText,
              isUngroupedSelected && styles.pillTextActive,
            ]}
          >
            Ungrouped
          </Text>
        </TouchableOpacity>

        {/* Expand/Collapse Pill */}
        {hasMoreGroups && (
          <TouchableOpacity
            style={[styles.pill, styles.morePill]}
            onPress={() => setIsExpanded(!isExpanded)}
            activeOpacity={0.7}
          >
            <Text style={styles.morePillText}>
              {isExpanded ? 'Show Less' : `+${hiddenGroupCount}`}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </BlurView>
  );
};

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
  },
  content: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 8,
  },
  pill: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  pillDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    flexShrink: 0,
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
  morePill: {
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    borderColor: 'rgba(152, 221, 228, 0.3)',
  },
  morePillText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#98DDE4',
    letterSpacing: 0.2,
  },
});
