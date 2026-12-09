import React, { useState, useRef, useEffect, forwardRef } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Modal,
  Keyboard,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  useAnimatedReaction,
} from 'react-native-reanimated';
import { Source, SummaryNode, isApiError } from '../types';
import { api } from '../services/api';
import { supabase } from '../config/supabase';
import { localStorageService } from '../services/localStorage';
import { storageSettings } from '../services/storageSettings';
import PodcastDrawer from './PodcastDrawer';
import RichDocumentEditor, { RichDocumentEditorHandle } from './RichDocumentEditor';
import { AnnotationBlock, DocumentContent } from './ContentBlock';

interface DocumentEditorProps {
  source: Source;
  sourceContent: string;
  onDocumentChange?: (document: DocumentContent) => void;
  onCreateAnnotation?: (annotationBlock: AnnotationBlock) => void;
  onJumpToHighlight?: (annotationId: string) => void;
  isStudyTabActive?: boolean;
}

function DocumentEditor(
  {
    source,
    sourceContent,
    onDocumentChange,
    onCreateAnnotation,
    onJumpToHighlight,
    isStudyTabActive,
  }: DocumentEditorProps,
  ref: React.Ref<RichDocumentEditorHandle>
) {
  const [showPodcastModal, setShowPodcastModal] = useState(false);

  // Animation values
  const modalOpacity = useSharedValue(0);
  const overlayOpacity = useSharedValue(0);

  // Animation effects for backdrop
  useEffect(() => {
    if (showPodcastModal) {
      overlayOpacity.value = withTiming(1, { duration: 200 });
      modalOpacity.value = withTiming(1, { duration: 200 });
    }
  }, [showPodcastModal]);

  const animatedOverlayStyle = useAnimatedStyle(() => ({
    opacity: overlayOpacity.value,
  }));

  const animatedModalStyle = useAnimatedStyle(() => ({
    opacity: modalOpacity.value,
  }));

  const closePodcastModal = () => {
    setShowPodcastModal(false);
  };

  return (
    <>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        {/* Rich Document Editor with podcast functionality */}
        <RichDocumentEditor
          ref={ref}
          source={source}
          sourceContent={sourceContent}
          onDocumentChange={onDocumentChange}
          onShowPodcastDrawer={() => setShowPodcastModal(true)}
          podcastDrawerVisible={showPodcastModal}
          onCreateAnnotation={onCreateAnnotation}
          onJumpToHighlight={onJumpToHighlight}
          isStudyTabActive={isStudyTabActive}
        />
      </KeyboardAvoidingView>

      {/* Podcast Modal */}
      <Modal
        transparent={true}
        visible={showPodcastModal}
        animationType="fade"
        onRequestClose={closePodcastModal}
      >
        <Animated.View style={[styles.modalOverlay, animatedOverlayStyle]}>
          <TouchableOpacity
            style={styles.modalBackdrop}
            activeOpacity={1}
            onPress={closePodcastModal}
          />
          <Animated.View style={[styles.modalContainer, animatedModalStyle]}>
            <PodcastDrawer
              source={source}
              visible={showPodcastModal}
              onClose={closePodcastModal}
            />
          </Animated.View>
        </Animated.View>
      </Modal>
    </>
  );
}

export default forwardRef<RichDocumentEditorHandle, DocumentEditorProps>(DocumentEditor);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#0a0a0a',
  },
  // Modal styles
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  modalContainer: {
    backgroundColor: 'transparent',
    borderRadius: 16,
    margin: 20,
    maxWidth: 500,
    height: '60%',
    width: '90%',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 10,
    },
    shadowOpacity: 0.5,
    shadowRadius: 20,
    elevation: 20,
    overflow: 'hidden',
  },
});
