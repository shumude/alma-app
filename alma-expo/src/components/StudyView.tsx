import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  TextInput,
  ActivityIndicator,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Source, SummaryNode } from '../types';
import { api, ImageData } from '../services/api';
import { supabase } from '../config/supabase';
import { loadPhotosAsBase64 } from '../services/imageLoader';

interface StudyViewProps {
  source: Source;
  nodes: SummaryNode[];
  onNodeSelect: (node: SummaryNode) => void;
  onNodesUpdate: (nodes: SummaryNode[]) => void;
  sourceContent: string;
}

export default function StudyView({
  source,
  nodes,
  onNodeSelect,
  onNodesUpdate,
  sourceContent,
}: StudyViewProps) {
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(false);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [notes, setNotes] = useState<{ [key: string]: string }>({});
  const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
  const [tempNote, setTempNote] = useState('');
  const [sourceImages, setSourceImages] = useState<ImageData[]>([]);

  // Don't auto-generate - let user trigger it
  // useEffect(() => {
  //   if (nodes.length === 0 && sourceContent) {
  //     generateOutline();
  //   }
  // }, [sourceContent]);

  // Load existing notes from local storage or database
  useEffect(() => {
    loadNotes();
  }, [source.id]);

  // Load images if photo source
  useEffect(() => {
    const loadImages = async () => {
      if (source.type === 'photo' && source.photo_content_ids && source.photo_content_ids.length > 0) {
        try {
          const images = await loadPhotosAsBase64(source.photo_content_ids);
          setSourceImages(images);
        } catch (error) {
          console.error('Error loading photo images:', error);
        }
      }
    };
    loadImages();
  }, [source.id, source.type, source.photo_content_ids]);

  const loadNotes = async () => {
    // For now, using local state. You could save these to Supabase or AsyncStorage
    // This is a placeholder for loading saved notes
  };

  const saveNote = async (nodeId: string, noteText: string) => {
    setNotes(prev => ({
      ...prev,
      [nodeId]: noteText,
    }));
    // Here you could save to Supabase or AsyncStorage
    setEditingNoteId(null);
    setTempNote('');
  };

  const generateOutline = async () => {
    setLoading(true);
    try {
      // Use generateOutline for photo sources with images, summarize for text
      const result = source.type === 'photo' && sourceImages.length > 0
        ? await api.generateOutline(sourceContent, 3, source.id, sourceImages)
        : await api.summarize(sourceContent, 3);

      if ('error' in result) {
        console.error('Outline generation API error:', result.error);
        Alert.alert('Error', 'Unable to generate outline. Please try again.');
        return;
      }

      // Note: Outline nodes are now saved in the rich document JSON system
      // No need to fetch from summary_nodes table
      if (result.nodes) {
        onNodesUpdate(result.nodes);
      }
    } catch (error) {
      console.error('Failed to generate outline:', error);
      Alert.alert('Error', 'Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const toggleNode = (nodeId: string) => {
    setExpandedNodes(prev => {
      const newSet = new Set(prev);
      if (newSet.has(nodeId)) {
        newSet.delete(nodeId);
      } else {
        newSet.add(nodeId);
      }
      return newSet;
    });
  };

  const handleNodeSelect = (node: SummaryNode) => {
    setSelectedNodeId(node.id);
    onNodeSelect(node);
  };

  const startEditingNote = (nodeId: string) => {
    setEditingNoteId(nodeId);
    setTempNote(notes[nodeId] || '');
  };

  const renderNode = (node: SummaryNode, depth: number = 0) => {
    const isExpanded = expandedNodes.has(node.id);
    const isSelected = selectedNodeId === node.id;
    const hasNote = !!notes[node.id];
    const isEditingNote = editingNoteId === node.id;

    // Calculate actual depth from path (count dots)
    const actualDepth = node.path.split('.').filter(p => p).length - 1;

    const childNodes = nodes.filter(n => {
      const parentPath = node.path + '.';
      return n.path.startsWith(parentPath) &&
             n.path.substring(parentPath.length).indexOf('.') === -1;
    });

    return (
      <View key={node.id} style={[styles.nodeContainer, { marginLeft: actualDepth * 20 }]}>
        <View style={styles.nodeHeader}>
          <TouchableOpacity
            style={[styles.nodeContent, isSelected && styles.selectedNode]}
            onPress={() => handleNodeSelect(node)}
          >
            {childNodes.length > 0 && (
              <TouchableOpacity
                style={styles.expandButton}
                onPress={() => toggleNode(node.id)}
              >
                <Ionicons
                  name={isExpanded ? 'chevron-down' : 'chevron-forward'}
                  size={16}
                  color="#98DDE4"
                />
              </TouchableOpacity>
            )}

            <View style={styles.nodeTextContainer}>
              {node.title && (
                <Text style={styles.nodeTitle}>{node.title}</Text>
              )}
              {node.bullets && node.bullets.length > 0 ? (
                <View style={styles.bulletsContainer}>
                  {node.bullets.map((bullet, index) => (
                    <View key={index} style={styles.bulletItem}>
                      <Text style={styles.bulletPoint}>•</Text>
                      <Text style={styles.bulletText}>{bullet}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                <Text style={styles.nodeText} numberOfLines={3}>
                  {node.text}
                </Text>
              )}
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.noteButton, hasNote && styles.noteButtonActive]}
            onPress={() => startEditingNote(node.id)}
          >
            <Ionicons
              name={hasNote ? 'document-text' : 'document-text-outline'}
              size={20}
              color={hasNote ? '#98DDE4' : '#666'}
            />
          </TouchableOpacity>
        </View>

        {isEditingNote && (
          <View style={styles.noteEditor}>
            <TextInput
              style={styles.noteInput}
              value={tempNote}
              onChangeText={setTempNote}
              placeholder="Add your notes here..."
              placeholderTextColor="#666"
              multiline
              autoFocus
            />
            <View style={styles.noteActions}>
              <TouchableOpacity
                style={styles.saveButton}
                onPress={() => saveNote(node.id, tempNote)}
              >
                <Text style={styles.saveButtonText}>Save</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => {
                  setEditingNoteId(null);
                  setTempNote('');
                }}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        {hasNote && !isEditingNote && (
          <View style={styles.noteDisplay}>
            <Text style={styles.noteText}>{notes[node.id]}</Text>
          </View>
        )}

        {isExpanded && childNodes.map(child => renderNode(child, actualDepth + 1))}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#98DDE4" />
        <Text style={styles.loadingText}>Generating study outline...</Text>
      </View>
    );
  }

  // Root nodes are those with single-segment paths (e.g., '0', '1', '2')
  const rootNodes = nodes.filter(n => !n.path.includes('.') || n.path.split('.').filter(p => p).length === 1);

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      <View style={styles.header}>
        <Text style={styles.headerTitle}>Study Mode</Text>
        <Text style={styles.headerSubtitle}>Outline with Notes</Text>
      </View>

      {rootNodes.length === 0 ? (
        <TouchableOpacity style={styles.generateButton} onPress={generateOutline}>
          <Ionicons name="create-outline" size={24} color="#FFFFFF" />
          <Text style={styles.generateButtonText}>Generate Study Outline</Text>
        </TouchableOpacity>
      ) : (
        <View style={styles.outlineContainer}>
          {rootNodes.map(node => renderNode(node))}
        </View>
      )}

      <View style={styles.instructions}>
        <Text style={styles.instructionText}>
          <Ionicons name="information-circle" size={14} color="#666" /> Tap sections to read •
          Tap note icon to add personal notes
        </Text>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  contentContainer: {
    padding: 20,
  },
  header: {
    marginBottom: 20,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  headerSubtitle: {
    fontSize: 14,
    color: '#666',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#666',
  },
  generateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    backgroundColor: '#98DDE4',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 8,
    alignSelf: 'center',
  },
  generateButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  outlineContainer: {
    gap: 8,
  },
  nodeContainer: {
    marginBottom: 8,
  },
  nodeHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
  },
  nodeContent: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: 12,
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#333',
  },
  selectedNode: {
    borderColor: '#98DDE4',
    backgroundColor: '#0a2a2a',
  },
  expandButton: {
    padding: 4,
    marginRight: 8,
  },
  nodeTextContainer: {
    flex: 1,
  },
  nodeTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 8,
  },
  nodeText: {
    fontSize: 14,
    lineHeight: 20,
    color: '#CCC',
  },
  bulletsContainer: {
    gap: 6,
  },
  bulletItem: {
    flexDirection: 'row',
    gap: 8,
  },
  bulletPoint: {
    color: '#98DDE4',
    fontSize: 14,
  },
  bulletText: {
    flex: 1,
    fontSize: 14,
    lineHeight: 20,
    color: '#CCC',
  },
  noteButton: {
    padding: 8,
    borderRadius: 6,
    backgroundColor: '#1a1a1a',
    borderWidth: 1,
    borderColor: '#333',
  },
  noteButtonActive: {
    backgroundColor: '#0a2a2a',
    borderColor: '#98DDE4',
  },
  noteEditor: {
    marginTop: 8,
    padding: 12,
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#98DDE4',
  },
  noteInput: {
    color: '#FFFFFF',
    fontSize: 14,
    lineHeight: 20,
    minHeight: 60,
    maxHeight: 150,
  },
  noteActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 10,
  },
  saveButton: {
    flex: 1,
    backgroundColor: '#98DDE4',
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontWeight: '600',
  },
  cancelButton: {
    flex: 1,
    backgroundColor: '#333',
    paddingVertical: 8,
    borderRadius: 6,
    alignItems: 'center',
  },
  cancelButtonText: {
    color: '#FFFFFF',
  },
  noteDisplay: {
    marginTop: 8,
    padding: 10,
    backgroundColor: '#1a1a1a',
    borderRadius: 6,
    borderLeftWidth: 3,
    borderLeftColor: '#98DDE4',
  },
  noteText: {
    fontSize: 13,
    lineHeight: 18,
    color: '#AAA',
    fontStyle: 'italic',
  },
  instructions: {
    marginTop: 20,
    padding: 12,
    backgroundColor: '#1a1a1a',
    borderRadius: 8,
  },
  instructionText: {
    fontSize: 12,
    color: '#666',
    textAlign: 'center',
  },
});