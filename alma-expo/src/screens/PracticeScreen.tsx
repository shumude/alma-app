import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as FileSystem from 'expo-file-system';
import PracticeView from '../components/PracticeView';
import { AlmaSpinner } from '../components/AlmaSpinner';
import { Source, SummaryNode } from '../types';
import { supabase } from '../config/supabase';
import { storageService } from '../services/storage';
import { storageSettings } from '../services/storageSettings';

interface PracticeScreenProps {
  route: {
    params: {
      source: Source;
      nodes?: SummaryNode[];
      sourceContent?: string;
    };
  };
  navigation: any;
}

export default function PracticeScreen({ route, navigation }: PracticeScreenProps) {
  const [source, setSource] = useState<Source>(route.params.source);
  const [nodes, setNodes] = useState<SummaryNode[]>(route.params.nodes || []);
  const [sourceContent, setSourceContent] = useState(route.params.sourceContent || '');
  const [loading, setLoading] = useState(!route.params.sourceContent);

  useEffect(() => {
    // Refresh source metadata to get latest practice file paths
    refreshSourceMetadata();

    if (!route.params.sourceContent) {
      loadContent();
    }
  }, []);

  const refreshSourceMetadata = async () => {
    try {
      console.log('🔄 [PRACTICE-SCREEN] Refreshing source metadata...');

      await storageSettings.loadSettings();
      const isLocalMode = storageSettings.isLocalOnly();

      let updatedSource: Source | null = null;

      if (isLocalMode) {
        // Load from local storage
        try {
          console.log('📱 [PRACTICE-SCREEN] Loading source metadata from local storage...');
          updatedSource = await storageService.localStorage.loadSourceMetadata(source.id);
          console.log('✅ [PRACTICE-SCREEN] Source metadata loaded from local storage', {
            hasFlashcards: !!updatedSource?.flashcards_file,
            hasQuiz: !!updatedSource?.quiz_file
          });
        } catch (error) {
          console.warn('⚠️ [PRACTICE-SCREEN] Failed to load from local storage, falling back to cloud:', error);
        }
      }

      // Fallback to cloud database if not in local mode or local load failed
      if (!updatedSource) {
        const { data, error } = await supabase
          .from('sources')
          .select('*')
          .eq('id', source.id)
          .single();

        if (!error && data) {
          updatedSource = data;
          console.log('✅ [PRACTICE-SCREEN] Source metadata refreshed from cloud', {
            hasFlashcards: !!data.flashcards_file,
            hasQuiz: !!data.quiz_file
          });
        }
      }

      if (updatedSource) {
        setSource(updatedSource);
      }
    } catch (error) {
      console.error('❌ [PRACTICE-SCREEN] Failed to refresh source metadata:', error);
    }
  };

  const loadContent = async () => {
    if (!source) return;

    setLoading(true);
    try {
      let content = '';

      // Load text content from fixed path (cloud first)
      try {
        console.log('📥 [PRACTICE] Loading source content for:', source.id);

        // Always try cloud storage first (source of truth) - storage mode only affects saving, not viewing
        const userId = await storageService.getUserId();
        const sourcePath = `${userId}/sources/${source.id}.txt`;
        console.log('☁️ [PRACTICE] Attempting cloud download from fixed path:', sourcePath);

        const { data: urlData, error: urlError } = await supabase.storage
          .from('alma-uploads')
          .createSignedUrl(sourcePath, 60);

        if (!urlError && urlData?.signedUrl) {
          console.log('🔗 [PRACTICE] Got signed URL, fetching content...');
          const response = await fetch(urlData.signedUrl);
          if (response.ok) {
            content = await response.text();
            console.log(`✅ [PRACTICE] Cloud content loaded successfully (${content.length} chars)`);
          } else {
            console.warn('⚠️ [PRACTICE] Fetch response not OK:', response.status);
          }
        } else {
          console.warn('⚠️ [PRACTICE] Failed to create signed URL:', urlError?.message);
        }

        // Fallback to content_id (backward compat for old sources)
        if (!content && source.content_id) {
          console.log('🔄 [PRACTICE] Falling back to content_id:', source.content_id.substring(0, 16) + '...');
          content = await storageService.downloadContentById(source.content_id);
          console.log(`✅ [PRACTICE] Content loaded via content_id (${content.length} chars)`);
        }

        // Last fallback - don't set placeholder text for audio sources
        if (!content) {
          console.warn('❌ [PRACTICE] No content available from any source');
          if (source.type !== 'audio') {
            content = 'No content available';
          }
        }
      } catch (error) {
        console.error('❌ [PRACTICE] Failed to load source content:', error);
        if (source.type !== 'audio') {
          content = 'Content unavailable';
        }
      }

      setSourceContent(content || '');
    } catch (error) {
      console.error('Failed to load content:', error);
      if (source.type !== 'audio') {
        setSourceContent('Content is currently unavailable');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleBack = () => {
    navigation.goBack();
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header with title and back button */}
      <View style={styles.headerContainer}>
        <LinearGradient
          colors={['rgba(152, 221, 228, 0.2)', 'rgba(152, 221, 228, 0.1)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={styles.headerGradientBorder}
        >
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.backButton}
              onPress={handleBack}
              hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
            >
              <Ionicons name="chevron-back" size={24} color="#FFFFFF" />
            </TouchableOpacity>
            <Text style={styles.title} numberOfLines={1}>
              {source.title}
            </Text>
            <View style={styles.headerSpacer} />
            <View style={styles.headerFogOverlay} pointerEvents="none" />
          </View>
        </LinearGradient>
      </View>

      {/* Practice Content */}
      <View style={styles.contentContainer}>
        {loading ? (
          <View style={styles.loadingContainer}>
            <AlmaSpinner size={60} color="#98DDE4" />
            <Text style={styles.loadingText}>Loading practice content...</Text>
          </View>
        ) : (
          <PracticeView
            source={source}
            nodes={nodes}
            sourceContent={sourceContent}
          />
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  headerContainer: {
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 16,
  },
  headerGradientBorder: {
    borderRadius: 16,
    padding: 1,
  },
  header: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#000000',
    borderRadius: 15,
    overflow: 'hidden',
  },
  headerFogOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    pointerEvents: 'none',
  },
  backButton: {
    marginRight: 12,
    padding: 4,
  },
  title: {
    flex: 1,
    fontSize: 20,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  headerSpacer: {
    width: 40,
  },
  contentContainer: {
    flex: 1,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 40,
  },
  loadingText: {
    fontSize: 16,
    color: '#999',
    marginTop: 16,
  },
});
