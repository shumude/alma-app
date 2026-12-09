import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Group } from '../types';
import { BlurView } from 'expo-blur';

interface GroupHeaderProps {
  group: Group | null; // null for "Ungrouped" section
  sourceCount: number;
  isExpanded: boolean;
  onPress: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
}

export const GroupHeader: React.FC<GroupHeaderProps> = ({
  group,
  sourceCount,
  isExpanded,
  onPress,
  onEdit,
  onDelete,
}) => {
  const groupName = group?.name || 'Ungrouped';
  const groupIcon = group?.icon || 'folder-outline';
  const groupColor = group?.color || '#98DDE4';

  return (
    <View style={styles.container}>
      <BlurView intensity={15} tint="dark" style={styles.blurContainer}>
        <TouchableOpacity
          style={[
            styles.header,
            isExpanded && styles.headerExpanded,
          ]}
          onPress={onPress}
          activeOpacity={0.7}
        >
          {/* Group Icon with Glow */}
          <View style={[styles.iconWrapper, { borderColor: `${groupColor}30` }]}>
            <View style={[styles.iconContainer, { backgroundColor: `${groupColor}15` }]}>
              <Ionicons name={groupIcon as any} size={20} color={groupColor} />
            </View>
          </View>

          {/* Group Name and Count */}
          <View style={styles.content}>
            <Text style={styles.title} numberOfLines={1}>
              {groupName}
            </Text>
            <Text style={styles.count}>
              {sourceCount} {sourceCount === 1 ? 'source' : 'sources'}
            </Text>
          </View>

          {/* Right Actions */}
          <View style={styles.rightContainer}>
            {/* Edit button (only for non-ungrouped) */}
            {group && onEdit && (
              <TouchableOpacity
                style={styles.actionButton}
                onPress={(e) => {
                  e.stopPropagation();
                  onEdit();
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="pencil" size={16} color="#98DDE4" />
              </TouchableOpacity>
            )}

            {/* Delete button (only for non-ungrouped) */}
            {group && onDelete && (
              <TouchableOpacity
                style={styles.actionButton}
                onPress={(e) => {
                  e.stopPropagation();
                  onDelete();
                }}
                hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
              >
                <Ionicons name="trash-outline" size={16} color="#FF6B6B" />
              </TouchableOpacity>
            )}

            {/* Expand/Collapse Chevron */}
            <Ionicons
              name={isExpanded ? 'chevron-down' : 'chevron-forward'}
              size={20}
              color="#98DDE4"
              style={styles.chevron}
            />
          </View>
        </TouchableOpacity>
      </BlurView>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#000000',
  },
  blurContainer: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: 'rgba(152, 221, 228, 0.1)',
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 16,
    backgroundColor: 'rgba(10, 10, 10, 0.4)',
  },
  headerExpanded: {
    backgroundColor: 'rgba(152, 221, 228, 0.05)',
  },
  iconWrapper: {
    borderWidth: 1,
    borderRadius: 12,
    padding: 8,
    marginRight: 12,
  },
  iconContainer: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: {
    flex: 1,
    justifyContent: 'center',
  },
  title: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 3,
    letterSpacing: 0.2,
  },
  count: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
    fontWeight: '400',
  },
  rightContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  actionButton: {
    padding: 6,
  },
  chevron: {
    marginLeft: 4,
  },
});
