import React, { useState, useEffect } from 'react';
import {
  Text,
  View,
  TouchableOpacity,
  StyleSheet,
  Modal,
  SafeAreaView,
  ScrollView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AnnotationBlock } from './ContentBlock';

interface TextSegment {
  text: string;
  isHighlighted: boolean;
  annotationId?: string;
  startIndex: number;
  endIndex: number;
}

interface HighlightedTextRendererProps {
  text: string;
  annotations: AnnotationBlock[];
  onAnnotationPress: (annotation: AnnotationBlock) => void;
  onTextSelection?: (start: number, end: number) => void;
  showNoteButton?: boolean;
  onNotePress?: () => void;
  registerAnnotationRef?: (annotationId: string, ref: any | null) => void;
  activeAnnotationId?: string | null;
  onEnterSelectionMode?: (startIndex?: number) => void;
}

export default function HighlightedTextRenderer({
  text,
  annotations,
  onAnnotationPress,
  onTextSelection,
  showNoteButton,
  onNotePress,
  registerAnnotationRef,
  activeAnnotationId,
  onEnterSelectionMode,
}: HighlightedTextRendererProps) {
  const [segments, setSegments] = useState<TextSegment[]>([]);
  const [showAnnotationModal, setShowAnnotationModal] = useState(false);
  const [selectedAnnotation, setSelectedAnnotation] = useState<AnnotationBlock | null>(null);

  useEffect(() => {
    // Create text segments with highlighting
    const createSegments = () => {
      if (!text || annotations.length === 0) {
        return [{ text, isHighlighted: false, startIndex: 0, endIndex: text.length }];
      }

      // Sort annotations by start position
      const sortedAnnotations = [...annotations].sort((a, b) => a.startPosition - b.startPosition);
      
      const segments: TextSegment[] = [];
      let currentIndex = 0;

      for (const annotation of sortedAnnotations) {
        // Add text before annotation
        if (currentIndex < annotation.startPosition) {
          segments.push({
            text: text.substring(currentIndex, annotation.startPosition),
            isHighlighted: false,
            startIndex: currentIndex,
            endIndex: annotation.startPosition,
          });
        }

        // Add highlighted annotation text
        segments.push({
          text: text.substring(annotation.startPosition, annotation.endPosition),
          isHighlighted: true,
          annotationId: annotation.annotationId,
          startIndex: annotation.startPosition,
          endIndex: annotation.endPosition,
        });

        currentIndex = annotation.endPosition;
      }

      // Add remaining text after last annotation
      if (currentIndex < text.length) {
        segments.push({
          text: text.substring(currentIndex),
          isHighlighted: false,
          startIndex: currentIndex,
          endIndex: text.length,
        });
      }

      return segments;
    };

    setSegments(createSegments());
  }, [text, annotations]);

  const handleAnnotationPress = (annotationId: string) => {
    const annotation = annotations.find(a => a.annotationId === annotationId);
    if (annotation) {
      setSelectedAnnotation(annotation);
      setShowAnnotationModal(true);
    }
  };

  const handleJumpToNote = () => {
    if (selectedAnnotation) {
      onAnnotationPress(selectedAnnotation);
      setShowAnnotationModal(false);
    }
  };

  return (
    <>
      <Text style={styles.text}>
        {segments.map((segment, index) => {
          const isHighlighted = segment.isHighlighted && segment.annotationId;
          const segmentStyles = [styles.segmentText];

          if (isHighlighted) {
            segmentStyles.push(styles.highlightedSegment);
          }
          if (isHighlighted && activeAnnotationId === segment.annotationId) {
            segmentStyles.push(styles.activeHighlightedSegment);
          }

          const handlePress = isHighlighted
            ? () => handleAnnotationPress(segment.annotationId!)
            : undefined;

          return (
            <Text
              key={`${segment.startIndex}-${segment.endIndex}-${index}`}
              style={segmentStyles}
              onPress={handlePress}
              suppressHighlighting={!isHighlighted}
              ref={
                isHighlighted && segment.annotationId
                  ? (ref) => registerAnnotationRef?.(segment.annotationId!, ref)
                  : undefined
              }
            >
              {segment.text}
            </Text>
          );
        })}
      </Text>

      {/* Annotation Modal */}
      <Modal
        visible={showAnnotationModal}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setShowAnnotationModal(false)}
      >
        <SafeAreaView style={styles.modalContainer}>
          <TouchableOpacity
            style={styles.modalBackdrop}
            onPress={() => setShowAnnotationModal(false)}
          />
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Annotation</Text>
              <TouchableOpacity
                style={styles.closeButton}
                onPress={() => setShowAnnotationModal(false)}
              >
                <Ionicons name="close" size={24} color="#FFFFFF" />
              </TouchableOpacity>
            </View>
            
            {selectedAnnotation && (
              <ScrollView style={styles.modalBody}>
                <View style={styles.referenceSection}>
                  <Text style={styles.referenceLabel}>Referenced Text:</Text>
                  <Text style={styles.referenceText}>
                    "{selectedAnnotation.fullReferenceText}"
                  </Text>
                </View>
                
                <View style={styles.noteSection}>
                  <Text style={styles.noteLabel}>Your Note:</Text>
                  <Text style={styles.noteText}>
                    {selectedAnnotation.content || 'No note added yet'}
                  </Text>
                </View>
              </ScrollView>
            )}
            
            <View style={styles.modalActions}>
              <TouchableOpacity
                style={styles.jumpToNoteButton}
                onPress={handleJumpToNote}
              >
                <Ionicons name="arrow-forward" size={16} color="#FFFFFF" />
                <Text style={styles.jumpToNoteButtonText}>Jump to Note</Text>
              </TouchableOpacity>
            </View>
          </View>
        </SafeAreaView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  text: {
    fontSize: 16,
    lineHeight: 24,
    color: '#FFFFFF',
  },
  segmentText: {
    color: '#FFFFFF',
  },
  highlightedSegment: {
    backgroundColor: 'rgba(255, 235, 59, 0.18)',
    borderRadius: 4,
    paddingHorizontal: 2,
    paddingVertical: 1,
  },
  activeHighlightedSegment: {
    backgroundColor: 'rgba(152, 221, 228, 0.25)',
  },
  modalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  modalContent: {
    backgroundColor: '#1a1a1a',
    borderRadius: 16,
    margin: 20,
    maxWidth: 400,
    width: '90%',
    maxHeight: '80%',
    borderWidth: 1,
    borderColor: '#333',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#333',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
  },
  closeButton: {
    padding: 4,
  },
  modalBody: {
    padding: 20,
    maxHeight: 300,
  },
  referenceSection: {
    marginBottom: 16,
  },
  referenceLabel: {
    fontSize: 14,
    color: '#98DDE4',
    fontWeight: '500',
    marginBottom: 8,
  },
  referenceText: {
    fontSize: 14,
    color: '#FFFFFF',
    fontStyle: 'italic',
    lineHeight: 20,
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    padding: 12,
    borderRadius: 8,
  },
  noteSection: {
    marginBottom: 16,
  },
  noteLabel: {
    fontSize: 14,
    color: '#98DDE4',
    fontWeight: '500',
    marginBottom: 8,
  },
  noteText: {
    fontSize: 16,
    color: '#FFFFFF',
    lineHeight: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    padding: 12,
    borderRadius: 8,
  },
  modalActions: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#333',
  },
  jumpToNoteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#98DDE4',
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 8,
    gap: 8,
  },
  jumpToNoteButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
  },
});
