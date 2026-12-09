import React, { useRef, useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Platform, Alert, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Swipeable } from 'react-native-gesture-handler';
import { Source, Group } from '../types';
import { SyncStatusIndicator } from './SyncStatusIndicator';
import { loadPhotosAsBase64 } from '../services/imageLoader';

interface RecentSourceItemProps {
  source: Source;
  group?: Partial<Group>; // The group this source belongs to
  isLocalOnlyMode?: boolean; // Hide sync status in local-only mode
  onPress: () => void;
  onDelete?: () => void;
  onRetrySync?: () => void;
  onLongPress?: () => void;
}

export const RecentSourceItem: React.FC<RecentSourceItemProps> = ({
  source,
  group,
  isLocalOnlyMode = false,
  onPress,
  onDelete,
  onRetrySync,
  onLongPress,
}) => {
  const swipeableRef = useRef<Swipeable>(null);
  const [photoThumbnail, setPhotoThumbnail] = useState<string | null>(null);

  // Load photo thumbnail if this is a photo source
  useEffect(() => {
    const loadThumbnail = async () => {
      if (source.type === 'photo' && source.photo_content_ids && source.photo_content_ids.length > 0) {
        try {
          const images = await loadPhotosAsBase64([source.photo_content_ids[0]]);
          if (images.length > 0) {
            setPhotoThumbnail(`data:${images[0].mimeType};base64,${images[0].base64}`);
          }
        } catch (error) {
          console.error('Error loading photo thumbnail:', error);
        }
      }
    };
    loadThumbnail();
  }, [source.id, source.type, source.photo_content_ids]);

  const handleDeletePress = () => {
    if (onDelete) {
      Alert.alert(
        'Delete Source',
        `Are you sure you want to delete "${source.title}"?`,
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Delete',
            style: 'destructive',
            onPress: () => {
              swipeableRef.current?.close();
              onDelete();
            },
          },
        ]
      );
    }
  };

  const renderDeleteAction = () => (
    <View style={styles.deleteActionContainer}>
      <TouchableOpacity
        style={styles.deleteAction}
        onPress={handleDeletePress}
        activeOpacity={0.7}
      >
        <Ionicons name="trash-outline" size={14} color="#FF6B6B" />
        <Text style={styles.deleteActionText}>Delete</Text>
      </TouchableOpacity>
    </View>
  );

  const getSourceIcon = () => {
    if (source.type === 'photo') {
      return 'image';
    }
    if (source.is_transcript || source.type === 'audio') {
      return 'mic';
    }
    return 'document-text';
  };

  const getMainContentType = () => {
    // Main content type
    if (source.is_transcript || source.type === 'audio') return 'Audio';
    if (source.type === 'photo') return 'Photo';
    if (source.type === 'video') return 'Video';
    if (source.type === 'youtube') return 'Video';
    return 'Text';
  };

  const getSourceOrigin = () => {
    // Import method/origin
    if (source.is_transcript) return 'Transcript';

    // Check if it's a document source (has document_content_id)
    if (source.document_content_id) {
      if (source.document_mime_type?.includes('pdf')) return 'PDF';
      if (source.document_mime_type?.includes('word')) return 'DOCX';
      if (source.document_mime_type?.includes('presentation')) return 'PPTX';
      if (source.document_mime_type?.includes('text')) return 'TXT';
      return 'Document';
    }

    switch (source.type) {
      case 'audio': return 'Recording';
      case 'pdf': return 'PDF';
      case 'url': return 'Link';
      case 'text': return 'Manual';
      default: return '';
    }
  };

  const getSourceTypeLabel = () => {
    const mainType = getMainContentType();
    const origin = getSourceOrigin();
    return origin ? `${mainType} • ${origin}` : mainType;
  };

  const groupColor = group?.color || '#98DDE4';

  // Generate smart badge abbreviation
  const getGroupBadge = (groupName?: string) => {
    if (!groupName) return 'UG';

    const words = groupName.trim().split(/\s+/);

    if (words.length === 1) {
      // Single word: take first 2 letters
      return groupName.slice(0, 2).toUpperCase();
    } else {
      // Multiple words: take first letter of each word
      // Include numbers in the abbreviation
      return words
        .map(word => {
          // If word is a number, include it fully
          if (/^\d+$/.test(word)) return word;
          // Otherwise take first letter
          return word[0];
        })
        .join('')
        .toUpperCase();
    }
  };

  const groupBadge = getGroupBadge(group?.name);

  const getInitials = () => {
    if (!source.title) return 'S';
    return source.title
      .split(' ')
      .map(word => word[0])
      .join('')
      .substring(0, 2)
      .toUpperCase();
  };

  const getGradientColors = () => {
    // Predefined gradient palettes with distinct color combinations
    const gradients = [
      ['#4A90E2', '#8E44AD'], // Blue to Purple
      ['#E67E22', '#E74C3C'], // Orange to Red
      ['#16A085', '#2980B9'], // Teal to Blue
      ['#8E44AD', '#E74C3C'], // Purple to Red
      ['#F39C12', '#E74C3C'], // Amber to Red
      ['#27AE60', '#16A085'], // Green to Teal
      ['#2980B9', '#6B5B95'], // Blue to Purple
      ['#E94B6F', '#8E44AD'], // Rose to Purple
      ['#1ABC9C', '#27AE60'], // Turquoise to Green
      ['#C0392B', '#8E44AD'], // Red to Purple
      ['#4A90E2', '#1ABC9C'], // Blue to Turquoise
      ['#E67E22', '#C0392B'], // Orange to Deep Red
      ['#5B6FB0', '#E94B6F'], // Indigo to Rose
      ['#27AE60', '#2980B9'], // Green to Blue
      ['#F39C12', '#16A085'], // Amber to Teal
      ['#6B5B95', '#E67E22'], // Purple to Orange
      ['#1ABC9C', '#4A90E2'], // Turquoise to Blue
      ['#E74C3C', '#F39C12'], // Red to Amber
      ['#2980B9', '#27AE60'], // Blue to Green
      ['#8E44AD', '#16A085'], // Purple to Teal
    ];

    // Use source ID to consistently get the same gradient for the same source
    if (!source.id) return gradients[0];

    const hash = source.id.split('').reduce((acc, char) => {
      return char.charCodeAt(0) + ((acc << 5) - acc);
    }, 0);

    const index = Math.abs(hash) % gradients.length;
    return gradients[index];
  };

  return (
    <View style={styles.container}>
      <Swipeable
        ref={swipeableRef}
        renderRightActions={onDelete ? renderDeleteAction : undefined}
        rightThreshold={80}
        overshootRight={false}
        friction={2}
      >
        <TouchableOpacity
          style={styles.item}
          onPress={onPress}
          onLongPress={onLongPress}
          activeOpacity={0.7}
        >
        {group?.emoji ? (
          <Text style={styles.groupEmoji}>{group.emoji}</Text>
        ) : group ? (
          <View style={styles.iconContainer}>
            <Ionicons name={getSourceIcon()} size={20} color="#8E8E93" />
          </View>
        ) : photoThumbnail ? (
          <Image
            source={{ uri: photoThumbnail }}
            style={styles.photoThumbnail}
          />
        ) : (
          <View style={styles.thumbnail}>
            <LinearGradient
              colors={getGradientColors()}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.thumbnailGradient}
            >
              <Text style={styles.thumbnailText}>{getInitials()}</Text>
            </LinearGradient>
          </View>
        )}
        <View style={styles.content}>
          <Text style={styles.title} numberOfLines={1}>
            {source.title}
          </Text>
          <Text style={styles.subtitle}>
            {getSourceTypeLabel()}
          </Text>
        </View>
        <View style={styles.rightContainer}>
          {/* Group Badge - Only show if grouped */}
          {group && (
            <View
              style={[
                styles.groupBadge,
                {
                  backgroundColor: `${groupColor}15`,
                  borderColor: `${groupColor}30`,
                },
              ]}
            >
              <Text
                style={[
                  styles.groupBadgeText,
                  { color: groupColor },
                ]}
              >
                {groupBadge}
              </Text>
            </View>
          )}

          {!isLocalOnlyMode && source.sync_status && (
            <SyncStatusIndicator
              status={source.sync_status}
              onRetry={onRetrySync}
              size="small"
              showText={false}
            />
          )}
        </View>
      </TouchableOpacity>
      </Swipeable>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    backgroundColor: '#000000',
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#2C2C2E',
    backgroundColor: '#000000',
  },
  iconContainer: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: '#1C1C1E',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  groupEmoji: {
    fontSize: 20,
    width: 32,
    textAlign: 'center',
    marginRight: 12,
  },
  content: {
    flex: 1,
  },
  title: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '450',
    lineHeight: 20,
    marginBottom: 2,
    fontFamily: Platform.select({
      ios: 'Georgia',
      android: 'serif',
      default: 'Georgia',
    }),
  },
  subtitle: {
    color: '#8E8E93',
    fontSize: 14,
    lineHeight: 18,
    fontFamily: Platform.select({
      ios: 'System',
      android: 'sans-serif',
      default: 'System',
    }),
  },
  rightContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  groupBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
  },
  groupBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  deleteActionContainer: {
    justifyContent: 'center',
    alignItems: 'flex-end',
    paddingRight: 16,
  },
  deleteAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.3)',
  },
  deleteActionText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#FF6B6B',
  },
  thumbnail: {
    width: 32,
    height: 32,
    borderRadius: 8,
    overflow: 'hidden',
    marginRight: 12,
  },
  thumbnailGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
  },
  thumbnailText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '600',
    fontFamily: Platform.select({
      ios: 'Georgia',
      android: 'serif',
      default: 'Georgia',
    }),
  },
  photoThumbnail: {
    width: 32,
    height: 32,
    borderRadius: 8,
    marginRight: 12,
  },
});