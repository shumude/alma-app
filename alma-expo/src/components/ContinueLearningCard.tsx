import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Dimensions, Platform, Image } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { Source, Group } from '../types';
import { loadPhotosAsBase64 } from '../services/imageLoader';

const { width } = Dimensions.get('window');
const CARD_WIDTH = width - 32; // Full width minus padding
const CARD_HEIGHT = 100;

interface ContinueLearningCardProps {
  source: Source;
  group?: Partial<Group>;
  onPress: () => void;
}

export const ContinueLearningCard: React.FC<ContinueLearningCardProps> = ({
  source,
  group,
  onPress,
}) => {
  const [photoThumbnail, setPhotoThumbnail] = useState<string | null>(null);

  const hexToRgba = (hex: string, alpha: number) => {
    const normalized = hex.replace('#', '');
    const bigint = parseInt(normalized.length === 3
      ? normalized.split('').map(c => c + c).join('')
      : normalized, 16);
    const r = (bigint >> 16) & 255;
    const g = (bigint >> 8) & 255;
    const b = bigint & 255;
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  };

  // Load photo thumbnail if this is a photo source
  useEffect(() => {
    const loadPhotoThumbnail = async () => {
      // Add safety checks to prevent crashes on missing photo_content_ids
      if (source.type === 'photo' && 
          source.photo_content_ids && 
          Array.isArray(source.photo_content_ids) && 
          source.photo_content_ids.length > 0) {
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
    loadPhotoThumbnail();
  }, [source.id, source.type, source.photo_content_ids]);

  const getMainContentType = () => {
    // Main badge shows content type
    if (source.is_transcript || source.type === 'audio') return 'Audio';
    if (source.type === 'photo') return 'Photo';
    if (source.type === 'video') return 'Video';
    if (source.type === 'youtube') return 'Video';
    return 'Text';
  };

  const getSourceOrigin = () => {
    // Subtitle shows where the content came from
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

  const getSourceIcon = () => {
    if (source.is_transcript || source.type === 'audio') return 'mic';
    if (source.type === 'pdf') return 'document';
    if (source.type === 'url') return 'link';
    return 'document-text';
  };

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
    const hash = source.id.split('').reduce((acc, char) => {
      return char.charCodeAt(0) + ((acc << 5) - acc);
    }, 0);

    const index = Math.abs(hash) % gradients.length;
    return gradients[index];
  };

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

  const groupColor = group?.color || '#98DDE4';
  const groupBadge = getGroupBadge(group?.name);

  return (
    <TouchableOpacity style={styles.cardContainer} onPress={onPress} activeOpacity={0.8}>
      <LinearGradient
        colors={['rgba(255, 255, 255, 0.08)', 'rgba(0, 0, 0, 0.12)']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0, y: 1 }}
        style={styles.card}
      >
        <View style={styles.content}>
          {/* Thumbnail */}
          {photoThumbnail ? (
            <Image
              source={{ uri: photoThumbnail }}
              style={styles.photoThumbnail}
            />
          ) : (
            <View style={[styles.thumbnail, {
              shadowColor: getGradientColors()[0],
              shadowOpacity: 0.6,
              shadowRadius: 12,
              elevation: 12,
            }]}>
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

            {/* Main Content */}
            <View style={styles.mainContent}>
              <Text style={styles.title} numberOfLines={1}>
                {source.title}
              </Text>

              {/* Badge */}
              <View style={styles.badge}>
                <Text style={styles.badgeText}>{getMainContentType()}</Text>
              </View>

              {getSourceOrigin() && (
                <Text style={styles.subtitle}>
                  {getSourceOrigin()}
                </Text>
              )}
            </View>

            {/* Group Badge - Right Side */}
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
        </View>
        {/* Iridescent overlay derived from thumbnail gradient; for photos use subtle white/none */}
        {(
          // If we have a photo thumbnail, either skip or keep very subtle white
          photoThumbnail
            ? (
              <LinearGradient
                pointerEvents="none"
                colors={[
                  'rgba(255,255,255,0.02)',
                  'rgba(255,255,255,0.00)'
                ]}
                locations={[0, 1]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.iridescentOverlay}
              />
            )
            : (
              (() => {
                const [c1, c2] = getGradientColors();
                const overlayColors = [
                  hexToRgba(c1, 0.08),
                  hexToRgba(c2, 0.08),
                ];
                return (
                  <LinearGradient
                    pointerEvents="none"
                    colors={overlayColors}
                    locations={[0, 1]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={styles.iridescentOverlay}
                  />
                );
              })()
            )
        )}

        {/* Subtle top gloss */}
        <LinearGradient
          pointerEvents="none"
          colors={['rgba(255,255,255,0.02)', 'rgba(255,255,255,0.008)', 'rgba(255,255,255,0)']}
          locations={[0, 0.5, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 0, y: 1 }}
          style={styles.glossOverlay}
        />

      </LinearGradient>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  cardContainer: {
    width: CARD_WIDTH,
    height: CARD_HEIGHT,
    marginRight: 12,
    borderRadius: 14,
    overflow: 'hidden',
  },
  blurView: {
    width: '100%',
    height: '100%',
    borderRadius: 14,
    overflow: 'hidden',
  },
  card: {
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    width: '100%',
    height: '100%',
    overflow: 'hidden',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    height: '100%',
  },
  iridescentOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    borderRadius: 14,
  },
  glossOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 28,
    borderRadius: 14,
  },
  thumbnail: {
    width: 44,
    height: 44,
    borderRadius: 8,
    overflow: 'visible',
    marginRight: 12,
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  photoThumbnail: {
    width: 44,
    height: 44,
    borderRadius: 8,
    marginRight: 12,
    backgroundColor: '#FFFFFF',
    shadowColor: '#FFFFFF',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 8,
  },
  thumbnailGradient: {
    width: '100%',
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    overflow: 'hidden',
  },
  thumbnailText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    fontFamily: Platform.select({
      ios: 'Georgia',
      android: 'serif',
      default: 'Georgia',
    }),
  },
  mainContent: {
    flex: 1,
    justifyContent: 'center',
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
    color: 'rgba(255, 255, 255, 0.65)',
    fontSize: 12,
    lineHeight: 16,
    marginBottom: 6,
    fontFamily: Platform.select({
      ios: 'System',
      android: 'sans-serif',
      default: 'System',
    }),
  },
  badge: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    alignSelf: 'flex-start',
    marginBottom: 4,
    marginTop: 2,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
    fontFamily: Platform.select({
      ios: 'System',
      android: 'sans-serif',
      default: 'System',
    }),
  },
  groupBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    borderWidth: 1,
    alignSelf: 'center',
  },
  groupBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
});
