import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import OutlineView from './OutlineView';
import PodcastDrawer from './PodcastDrawer';
import { Source, SummaryNode } from '../types';

interface StudyViewWrapperProps {
  source: Source;
  nodes: SummaryNode[];
  onNodeSelect: (node: SummaryNode) => void;
  onNodesUpdate: (nodes: SummaryNode[]) => void;
  sourceContent: string;
}

export default function StudyViewWrapper({
  source,
  nodes,
  onNodeSelect,
  onNodesUpdate,
  sourceContent,
}: StudyViewWrapperProps) {
  const [notes, setNotes] = useState('');
  const [isNotesExpanded, setIsNotesExpanded] = useState(false);
  const [showPodcastDrawer, setShowPodcastDrawer] = useState(false);

  const handleOpenPodcastDrawer = async () => {
    // Check content size and warn user if it will be truncated
    const { checkContentSizeAndWarn } = await import('../utils/contentSizeWarning');
    const shouldContinue = await checkContentSizeAndWarn(sourceContent.length);
    if (!shouldContinue) {
      console.log('📥 [PODCAST] User cancelled due to content size warning');
      return;
    }

    setShowPodcastDrawer(true);
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
    >
      <ScrollView style={styles.scrollView}>
        {/* Podcast Section */}
        <View style={styles.podcastSection}>
          <TouchableOpacity
            style={styles.podcastButton}
            onPress={handleOpenPodcastDrawer}
          >
            <View style={styles.podcastButtonContent}>
              <View style={styles.podcastIconContainer}>
                <Ionicons name="mic" size={24} color="#98DDE4" />
              </View>
              <View style={styles.podcastTextContainer}>
                <Text style={styles.podcastTitle}>Generate Podcast</Text>
                <Text style={styles.podcastSubtitle}>Create an AI-generated podcast from this content</Text>
              </View>
            </View>
            <Ionicons name="chevron-forward" size={20} color="#666" />
          </TouchableOpacity>
        </View>

        {/* Notes Section */}
        <View style={styles.notesSection}>
          <TouchableOpacity
            style={styles.notesHeader}
            onPress={() => setIsNotesExpanded(!isNotesExpanded)}
          >
            <View style={styles.notesHeaderLeft}>
              <Ionicons
                name={isNotesExpanded ? 'chevron-down' : 'chevron-forward'}
                size={20}
                color="#98DDE4"
              />
              <Ionicons name="document-text" size={20} color="#98DDE4" />
              <Text style={styles.notesTitle}>Study Notes</Text>
            </View>
            <Text style={styles.notesHint}>
              {notes ? `${notes.split('\n').length} lines` : 'Tap to add notes'}
            </Text>
          </TouchableOpacity>

          {isNotesExpanded && (
            <View style={styles.notesContent}>
              <TextInput
                style={styles.notesInput}
                value={notes}
                onChangeText={setNotes}
                placeholder="Add your study notes here..."
                placeholderTextColor="#666"
                multiline
                textAlignVertical="top"
              />
              <View style={styles.notesActions}>
                <TouchableOpacity style={styles.noteButton}>
                  <Ionicons name="bookmark-outline" size={18} color="#98DDE4" />
                  <Text style={styles.noteButtonText}>Bookmark</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.noteButton}>
                  <Ionicons name="copy-outline" size={18} color="#98DDE4" />
                  <Text style={styles.noteButtonText}>Copy</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.noteButton}>
                  <Ionicons name="share-outline" size={18} color="#98DDE4" />
                  <Text style={styles.noteButtonText}>Share</Text>
                </TouchableOpacity>
              </View>
            </View>
          )}
        </View>

        {/* Divider */}
        <View style={styles.divider} />

        {/* Outline Section */}
        <View style={styles.outlineSection}>
          <View style={styles.outlineHeader}>
            <Ionicons name="list" size={20} color="#98DDE4" />
            <Text style={styles.outlineTitle}>Document Outline</Text>
          </View>
          <OutlineView
            source={source}
            nodes={nodes}
            onNodeSelect={onNodeSelect}
            onNodesUpdate={onNodesUpdate}
            sourceContent={sourceContent}
          />
        </View>
      </ScrollView>

      {/* Podcast Drawer */}
      {showPodcastDrawer && (
        <PodcastDrawer
          source={source}
          visible={showPodcastDrawer}
          onClose={() => setShowPodcastDrawer(false)}
        />
      )}
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  scrollView: {
    flex: 1,
  },
  podcastSection: {
    marginHorizontal: 16,
    marginTop: 10,
    marginBottom: 16,
  },
  podcastButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  podcastButtonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  podcastIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  podcastTextContainer: {
    flex: 1,
  },
  podcastTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  podcastSubtitle: {
    fontSize: 13,
    color: '#999',
  },
  notesSection: {
    backgroundColor: '#0a0a0a',
    marginTop: 0,
  },
  notesHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    marginHorizontal: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  notesHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  notesTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  notesHint: {
    fontSize: 13,
    color: '#666',
  },
  notesContent: {
    marginHorizontal: 16,
    marginTop: 8,
    backgroundColor: '#1a1a1a',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  notesInput: {
    fontSize: 15,
    lineHeight: 22,
    color: '#FFFFFF',
    minHeight: 120,
    maxHeight: 300,
  },
  notesActions: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#333',
  },
  noteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#0a0a0a',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#333',
  },
  noteButtonText: {
    fontSize: 12,
    color: '#98DDE4',
    fontWeight: '500',
  },
  divider: {
    height: 1,
    backgroundColor: '#333',
    marginHorizontal: 16,
    marginVertical: 20,
  },
  outlineSection: {
    flex: 1,
  },
  outlineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  outlineTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});