import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  TextInput,
  StyleSheet,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Keyboard,
  InputAccessoryView,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import Animated, { FadeInDown, FadeInUp, FadeOutUp } from 'react-native-reanimated';
import * as Clipboard from 'expo-clipboard';
import * as DocumentPicker from 'expo-document-picker';
import * as ImagePicker from 'expo-image-picker';
import { Paths } from 'expo-file-system';
import { v4 as uuidv4 } from 'uuid';
import { compressImage } from '../services/imageCompressor';

import { Source } from '../types';
import { supabase } from '../config/supabase';
import { localStorageService } from '../services/localStorage';
import { contentStorage } from '../services/contentStorage';
import { syncQueue } from '../services/syncQueue';
import { authService } from '../services/auth';
import { useUsageTracking } from '../contexts/UsageTrackingContext';
import { storageSettings } from '../services/storageSettings';
import { fetchUrlContent, isValidHttpUrl, isYouTubeUrl as checkYouTubeUrl, normalizeUrl } from '../services/urlContentFetcher';
import { youtubeTranscriptionService } from '../services/youtubeTranscription';
import { documentExtractor } from '../services/documentExtractor';
import AlmaAlert from '../components/AlmaAlert';
import { useUploadPolicy } from '../contexts/UploadPolicyContext';
import { getUploadAction, saveUploadPolicy } from '../utils/uploadPolicyManager';
import { GroupSelector } from '../components/GroupSelector';
import { GroupManagementSheet } from '../components/GroupManagementSheet';
import { Group } from '../types';
import BackButton from '../components/BackButton';
import { demoSourceService } from '../services/demoSourceService';
import { onboardingService } from '../services/onboardingService';
import { AddContentGuideTooltip } from '../components/AddContentGuideTooltip';

type SourceType = 'text' | 'audio' | 'link' | 'document' | 'photo';

export type AddContentParams = {
  initialSourceType?: SourceType;
  autoPaste?: boolean;
  initialLink?: string;
  initialTitle?: string;
  initialContent?: string;
};

type AddContentScreenProps = {
  navigation: any;
  route: { params?: AddContentParams };
};

// Constants for validation
const MAX_TEXT_LENGTH = 800000;
const TITLE_INPUT_ACCESSORY_ID = 'addContentTitleAccessory';
const CONTENT_INPUT_ACCESSORY_ID = 'addContentContentAccessory';

const AddContentScreen: React.FC<AddContentScreenProps> = ({ navigation, route }) => {
  const insets = useSafeAreaInsets();
  const params = route?.params ?? {};
  const { showUploadPolicyPrompt } = useUploadPolicy();
  const { incrementUsage, checkFeatureUsage } = useUsageTracking();
  const [sourceType, setSourceType] = useState<SourceType>(params.initialSourceType ?? 'text');
  const [pasteText, setPasteText] = useState(params.initialContent ?? '');
  const [title, setTitle] = useState(params.initialTitle ?? '');
  const [linkUrl, setLinkUrl] = useState(params.initialLink ?? '');
  const [selectedFile, setSelectedFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [selectedGroupId, setSelectedGroupId] = useState<string | undefined>(undefined); // undefined = Ungrouped
  const [groups, setGroups] = useState<Partial<Group>[]>([]);
  const [loading, setLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showSuccessBanner, setShowSuccessBanner] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [selectedPhotos, setSelectedPhotos] = useState<ImagePicker.ImagePickerAsset[]>([]);
  const [isCompressingPhotos, setIsCompressingPhotos] = useState(false);
  const [fetchedContent, setFetchedContent] = useState('');
  const [fetchedTitle, setFetchedTitle] = useState('');
  const [fetchedUrl, setFetchedUrl] = useState('');
  const [fetchError, setFetchError] = useState('');
  const [isFetchingDocument, setIsFetchingDocument] = useState(false);
  const [fetchedDocumentFile, setFetchedDocumentFile] = useState<DocumentPicker.DocumentPickerAsset | null>(null);
  const [showDuplicateAlert, setShowDuplicateAlert] = useState(false);
  const [duplicateInfo, setDuplicateInfo] = useState<{
    contentId: string;
    existingSources: any[];
    fileUri: string;
    fileName: string;
  } | null>(null);
  const [showUploadQueuedAlert, setShowUploadQueuedAlert] = useState(false);
  const [groupManagementVisible, setGroupManagementVisible] = useState(false);
  const [showAddContentGuide, setShowAddContentGuide] = useState(false);
  const bannerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const navigationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const autoPasteTriggered = useRef(false);
  const hasShownGuide = useRef(false);
  const scrollViewRef = useRef<ScrollView>(null);
  const titleInputRef = useRef<TextInput>(null);
  const contentInputRef = useRef<TextInput>(null);
  const prevSourceTypeRef = useRef<SourceType>(sourceType);

  const scrollToInput = useCallback((ref: React.RefObject<TextInput>) => {
    setTimeout(() => {
      ref.current?.measure((fx, fy, width, height, px, py) => {
        if (scrollViewRef.current && py !== undefined) {
          scrollViewRef.current.scrollTo({ y: Math.max(0, py - 100), animated: true });
        }
      });
    }, 100);
  }, []);

  const showSuccessToast = useCallback((message: string) => {
    if (bannerTimeoutRef.current) {
      clearTimeout(bannerTimeoutRef.current);
    }

    setSuccessMessage(message);
    setShowSuccessBanner(true);

    bannerTimeoutRef.current = setTimeout(() => {
      setShowSuccessBanner(false);
    }, 2200);
  }, []);

  const navigateToSource = useCallback(
    (source: Source) => {
      if (navigationTimeoutRef.current) {
        clearTimeout(navigationTimeoutRef.current);
      }

      // Use the CommonActions to reset and navigate properly
      navigation.reset({
        index: 0,
        routes: [
          {
            name: 'Main',
            state: {
              routes: [
                {
                  name: 'Focus',
                  params: {
                    source,
                    showSuccessBanner: true,
                  },
                },
              ],
            },
          },
        ],
      });
    },
    [navigation]
  );

  const pasteFromClipboard = useCallback(async () => {
    try {
      const clipboardContent = await Clipboard.getStringAsync();
      if (clipboardContent.trim()) {
        if (clipboardContent.length > MAX_TEXT_LENGTH) {
          Alert.alert(
            'Text Too Long',
            `Clipboard content exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit. Please use a smaller text or split it into multiple parts.`
          );
          return;
        }
        setPasteText(clipboardContent);
      } else {
        Alert.alert('Clipboard Empty', 'No text found in clipboard');
      }
    } catch (error) {
      console.error('Failed to read clipboard:', error);
      Alert.alert('Error', 'Unable to read clipboard. Please try again.');
    }
  }, []);

  useEffect(() => {
    if (params.autoPaste && !autoPasteTriggered.current) {
      autoPasteTriggered.current = true;
      
      if (params.initialSourceType === 'text') {
        pasteFromClipboard();
      } else if (params.initialSourceType === 'link') {
        pasteUrlFromClipboard();
      } else if (params.initialSourceType === 'document') {
        // Defer picker to ensure view is in window hierarchy
        setTimeout(() => {
          pickDocumentFile();
        }, 350);
      }
    }
  }, [params.autoPaste, params.initialSourceType, pasteFromClipboard, pasteUrlFromClipboard, pickDocumentFile]);

  useEffect(() => {
    return () => {
      if (bannerTimeoutRef.current) {
        clearTimeout(bannerTimeoutRef.current);
      }
      if (navigationTimeoutRef.current) {
        clearTimeout(navigationTimeoutRef.current);
      }
    };
  }, []);

  // Load groups
  useEffect(() => {
    const loadGroups = async () => {
      try {
        const allGroups = await localStorageService.listAllGroups();
        setGroups(allGroups);
      } catch (error) {
        console.error('Failed to load groups:', error);
      }
    };
    loadGroups();
  }, []);

  // Show guide on first entry during onboarding
  useEffect(() => {
    const showGuideIfNeeded = async () => {
      if (!params.fromOnboarding || hasShownGuide.current) return;

      const hasCreatedFirstSource = await onboardingService.hasCreatedFirstSource();
      if (hasCreatedFirstSource) return; // User already created a source

      hasShownGuide.current = true;
      // Small delay to let screen settle
      setTimeout(() => {
        setShowAddContentGuide(true);
      }, 600);
    };

    showGuideIfNeeded();
  }, [params.fromOnboarding]);

  // Handle guide dismissal - if no content added, populate with demo text
  const handleGuideClose = async () => {
    setShowAddContentGuide(false);

    // Check if user has created a source or already has content
    const hasCreated = await onboardingService.hasCreatedFirstSource();

    if (!hasCreated && !pasteText.trim()) {
      // User dismissed guide without adding content, populate with demo text
      console.log('📚 Populating form with demo content');
      setPasteText(demoSourceService.getDemoText());
      setTitle('Welcome to Alma - Quick Guide');
    }
  };

  // Handle onboarding: create demo source if user navigates back without adding content
  useEffect(() => {
    let unsubscribe: (() => void) | undefined;

    const handleBackDuringOnboarding = async () => {
      // Check if this is from onboarding
      if (!params.fromOnboarding) return;

      const hasCreatedFirstSource = await onboardingService.hasCreatedFirstSource();
      if (hasCreatedFirstSource) return; // User already created a source

      // Listen for when user navigates back
      unsubscribe = navigation.addListener('beforeRemove', async (e) => {
        // Check if user created a source before leaving
        const hasCreated = await onboardingService.hasCreatedFirstSource();

        if (!hasCreated && !isSaving) {
          // User is leaving without creating a source, create demo source
          console.log('📚 Creating demo source for user during onboarding');
          const demoSourceId = await demoSourceService.createDemoSource();

          if (demoSourceId) {
            await onboardingService.markFirstSourceCreated();
          }
        }
      });
    };

    // Execute the async function
    handleBackDuringOnboarding();

    // Return cleanup function
    return () => {
      if (unsubscribe) {
        unsubscribe();
      }
    };
  }, [params.fromOnboarding, navigation, isSaving]);

  // Clear fetched content when URL changes
  useEffect(() => {
    if (sourceType === 'link' && fetchedUrl && linkUrl.trim() !== fetchedUrl.trim()) {
      setFetchedContent('');
      setFetchError('');
      setFetchedUrl('');
    }
  }, [linkUrl, fetchedUrl, sourceType]);

  // Clear selected file when switching between document and audio types
  useEffect(() => {
    const prevType = prevSourceTypeRef.current;

    if (
      (prevType === 'document' && sourceType === 'audio') ||
      (prevType === 'audio' && sourceType === 'document')
    ) {
      setSelectedFile(null);
      setFetchedContent('');
      setFetchedDocumentFile(null);
      setFetchError('');
    }

    prevSourceTypeRef.current = sourceType;
  }, [sourceType]);

  // Clear fetched content when document file changes
  useEffect(() => {
    if (sourceType === 'document' && fetchedDocumentFile && selectedFile?.uri !== fetchedDocumentFile.uri) {
      setFetchedContent('');
      setFetchError('');
      setFetchedDocumentFile(null);
      setFetchedTitle('');
    }
  }, [selectedFile, fetchedDocumentFile, sourceType]);

  const loadGroups = useCallback(async () => {
    try {
      const allGroups = await localStorageService.listAllGroups();
      setGroups(allGroups);
    } catch (error) {
      console.error('Failed to load groups:', error);
    }
  }, []);

  const saveGroup = useCallback(async (groupData: Partial<Group>) => {
    try {
      const userId = authService.getCurrentUserId();
      if (!userId) {
        Alert.alert('Error', 'You must be logged in to create groups');
        return;
      }

      const isNew = !groupData.id;
      const groupId = groupData.id || uuidv4();
      const now = new Date().toISOString();

      const group: Partial<Group> = {
        ...groupData,
        id: groupId,
        user_id: userId,
        order_index: groupData.order_index || groups.length,
        created_at: groupData.created_at || now,
        updated_at: now,
        sync_status: 'pending' as const,
      };

      // Save locally
      await localStorageService.saveGroupMetadata(group);

      // Update UI immediately
      if (isNew) {
        setGroups(prev => [...prev, group]);
        setSelectedGroupId(groupId); // Auto-select newly created group
      } else {
        setGroups(prev => prev.map(g => g.id === groupId ? group : g));
      }

      // Sync to cloud
      await syncQueue.addGroupToQueue(group, 10);

      // Show success message
      setSuccessMessage(isNew ? 'Group created' : 'Group updated');
      setShowSuccessBanner(true);
      if (bannerTimeoutRef.current) {
        clearTimeout(bannerTimeoutRef.current);
      }
      bannerTimeoutRef.current = setTimeout(() => {
        setShowSuccessBanner(false);
      }, 2000);
    } catch (error) {
      console.error('Failed to save group:', error);
      Alert.alert('Error', 'Failed to save group. Please try again.');
    }
  }, [groups]);

  const clearTextContent = useCallback(() => {
    setPasteText('');
  }, []);

  const pasteUrlFromClipboard = useCallback(async () => {
    try {
      const clipboardContent = await Clipboard.getStringAsync();
      if (clipboardContent.trim()) {
        setLinkUrl(clipboardContent.trim());
      } else {
        Alert.alert('Clipboard Empty', 'No URL found in clipboard');
      }
    } catch (error) {
      console.error('Failed to read clipboard:', error);
      Alert.alert('Error', 'Unable to read clipboard. Please try again.');
    }
  }, []);

  const clearUrl = useCallback(() => {
    setLinkUrl('');
    setFetchedContent('');
    setFetchedUrl('');
    setFetchError('');
  }, []);

  const handleBack = useCallback(() => {
    if (!loading) {
      navigation.goBack();
    }
  }, [loading, navigation]);

  const pickAudioFile = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: ['audio/*'],
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const file = result.assets[0];

        if (file.size && file.size > 100 * 1024 * 1024) {
          Alert.alert('File Too Large', 'Please select an audio file smaller than 100MB');
          return;
        }

        setSelectedFile(file);
      }
    } catch (error) {
      console.error('Error picking audio file:', error);
      Alert.alert('Error', 'Unable to select file. Please try again.');
    }
  }, []);

  const pickDocumentFile = useCallback(async () => {
    try {
      const result = await DocumentPicker.getDocumentAsync({
        type: [
          'application/pdf',
          'text/plain',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.openxmlformats-officedocument.presentationml.presentation',
        ],
        copyToCacheDirectory: true,
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        const file = result.assets[0];

        if (file.size && file.size > 50 * 1024 * 1024) {
          Alert.alert('File Too Large', 'Please select a document smaller than 50MB');
          return;
        }

        setSelectedFile(file);
      }
    } catch (error) {
      console.error('Error picking document:', error);
      Alert.alert('Error', 'Unable to select document. Please try again.');
    }
  }, []);

  const pickPhotos = useCallback(async () => {
    try {
      const remainingSlots = 4 - selectedPhotos.length;
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 1,
        selectionLimit: remainingSlots,
      });

      if (!result.canceled && result.assets) {
        const newAssets = result.assets.slice(0, remainingSlots);
        setSelectedPhotos([...selectedPhotos, ...newAssets]);
      }
    } catch (error) {
      console.error('Error picking photos:', error);
      Alert.alert('Error', 'Unable to select photos. Please try again.');
    }
  }, [selectedPhotos]);

  const takePhoto = useCallback(async () => {
    try {
      // Request camera permissions
      const { status } = await ImagePicker.requestCameraPermissionsAsync();

      if (status !== 'granted') {
        Alert.alert(
          'Camera Permission Required',
          'Please enable camera access in Settings to take photos.',
          [{ text: 'OK' }]
        );
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        quality: 1,
        aspect: [4, 3],
      });

      if (!result.canceled && result.assets && result.assets[0]) {
        if (selectedPhotos.length >= 4) {
          Alert.alert('Photo Limit', 'You can add up to 4 photos. Remove a photo first.');
          return;
        }
        setSelectedPhotos([...selectedPhotos, result.assets[0]]);
      }
    } catch (error) {
      console.error('Error taking photo:', error);
      Alert.alert('Error', 'Unable to take photo. Please try again.');
    }
  }, [selectedPhotos]);

  const removePhoto = useCallback((index: number) => {
    setSelectedPhotos((prev) => prev.filter((_, i) => i !== index));
  }, []);

  const isYouTubeUrl = (url: string) => checkYouTubeUrl(url);

  const handleFetchUrl = useCallback(async () => {
    if (!linkUrl.trim()) {
      Alert.alert('Error', 'Please enter a URL');
      return;
    }

    if (!isValidHttpUrl(linkUrl)) {
      Alert.alert('Invalid URL', 'Please enter a valid HTTP or HTTPS URL');
      return;
    }

    setIsFetchingUrl(true);
    setFetchError('');
    setFetchedContent('');
    Keyboard.dismiss();

    try {
      const result = await fetchUrlContent(linkUrl);

      if (result.error) {
        setFetchError(result.error);
        setFetchedContent('');
        return;
      }

      // Check character limit for fetched content
      if (result.text.length > MAX_TEXT_LENGTH) {
        setFetchError(`Fetched content exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit (${result.text.toLocaleString()} characters). Please try a shorter URL or copy the content manually and split it into smaller parts.`);
        setFetchedContent('');
        return;
      }

      // Set the fetched content and title
      setFetchedContent(result.text);
      setFetchError('');
      if (!title.trim() && result.title) {
        setTitle(result.title);
        setFetchedTitle(result.title);
      }

      showSuccessToast('Content fetched successfully');
    } catch (error) {
      console.error('Error fetching URL:', error);
      setFetchError('Failed to fetch content from URL. Please try again.');
      setFetchedContent('');
    } finally {
      setIsFetchingUrl(false);
    }
  }, [linkUrl, title, showSuccessToast]);

  const handleFetchDocument = useCallback(async () => {
    if (!selectedFile) {
      Alert.alert('Error', 'Please select a document first');
      return;
    }

    console.log('📄 [AddContent] handleFetchDocument called');
    console.log('📄 [AddContent] Selected file:', {
      uri: selectedFile.uri,
      mimeType: selectedFile.mimeType,
      name: selectedFile.name,
      size: selectedFile.size,
    });

    setIsFetchingDocument(true);
    setFetchError('');
    setFetchedContent('');
    Keyboard.dismiss();

    try {
      console.log('📄 [AddContent] Calling documentExtractor.extractTextFromDocument');
      const result = await documentExtractor.extractTextFromDocument(
        selectedFile.uri,
        selectedFile.mimeType,
        selectedFile.name
      );
      console.log('📄 [AddContent] Document extraction result:', {
        success: result.success,
        textLength: result.text?.length || 0,
        error: result.error,
        fileType: result.fileType,
      });

      if (!result.success) {
        setFetchError(result.error || 'Failed to extract text from document');
        setFetchedContent('');
        return;
      }

      // Check character limit for extracted content
      if (result.text.length > MAX_TEXT_LENGTH) {
        setFetchError(`Extracted content exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit (${result.text.length.toLocaleString()} characters). Please try a shorter document or split it into multiple parts.`);
        setFetchedContent('');
        return;
      }

      // Set the fetched content
      setFetchedContent(result.text);
      setFetchedDocumentFile(selectedFile);
      setFetchError('');
      
      // Auto-fill title if empty
      if (!title.trim() && selectedFile.name) {
        const nameWithoutExt = selectedFile.name.replace(/\.[^/.]+$/, '');
        setTitle(nameWithoutExt);
        setFetchedTitle(nameWithoutExt);
      }

      showSuccessToast('Document text extracted successfully');
    } catch (error) {
      console.error('Error extracting document text:', error);
      setFetchError('Failed to extract text from document. Please try again.');
      setFetchedContent('');
    } finally {
      setIsFetchingDocument(false);
    }
  }, [selectedFile, title, showSuccessToast]);

  const resetForm = () => {
    setPasteText('');
    setTitle('');
    setLinkUrl('');
    setSourceType('text');
    setSelectedFile(null);
    setFetchedContent('');
    setFetchedTitle('');
    setFetchedUrl('');
    setFetchError('');
    setFetchedDocumentFile(null);
    setSelectedPhotos([]);
  };

  const createSource = useCallback(async () => {
    if (sourceType === 'photo' && selectedPhotos.length === 0) {
      Alert.alert('Error', 'Please select at least one photo');
      return;
    }

    // Check photo source limit before creating
    if (sourceType === 'photo') {
      const check = checkFeatureUsage('photo_source');
      if (!check.allowed) {
        Alert.alert(
          'Photo Source Limit Reached',
          `You've reached your photo source limit (${check.limit}/month). Upgrade to Plus for unlimited photo sources.`
        );
        return;
      }
    }

    if (sourceType === 'text' && !pasteText.trim()) {
      Alert.alert('Error', 'Please enter some text');
      return;
    }

    if (sourceType === 'text' && pasteText.length > MAX_TEXT_LENGTH) {
      Alert.alert(
        'Text Too Long',
        `Text content exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit. Please reduce the content or split it into multiple parts.`
      );
      return;
    }

    if (sourceType === 'link' && !linkUrl.trim()) {
      Alert.alert('Error', 'Please enter a URL');
      return;
    }

    if (sourceType === 'link' && fetchedContent.length > MAX_TEXT_LENGTH) {
      Alert.alert(
        'Content Too Long',
        `Fetched content exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit. Please try a shorter URL or use the Text source type to manually split the content.`
      );
      return;
    }

    if ((sourceType === 'document' || sourceType === 'audio') && !selectedFile) {
      Alert.alert('Error', 'Please select a file');
      return;
    }

    if (isSaving) {
      console.log('Save already in progress, ignoring duplicate request');
      return;
    }

    // Step 1: If it's a document and content hasn't been fetched, fetch it first
    if (sourceType === 'document' && !fetchedContent.trim()) {
      console.log('📄 [AddContent] Document needs extraction before save');
      console.log('📄 [AddContent] Selected file for extraction:', {
        uri: selectedFile?.uri,
        mimeType: selectedFile?.mimeType,
        name: selectedFile?.name,
        size: selectedFile?.size,
      });

      setIsFetchingDocument(true);
      setFetchError('');
      setLoading(true);
      Keyboard.dismiss();

      try {
        console.log('📄 [AddContent] Starting document extraction in createSource');
        const result = await documentExtractor.extractTextFromDocument(
          selectedFile!.uri,
          selectedFile!.mimeType,
          selectedFile!.name
        );
        console.log('📄 [AddContent] Extraction completed in createSource:', {
          success: result.success,
          textLength: result.text?.length || 0,
          error: result.error,
        });

        if (!result.success) {
          setFetchError(result.error || 'Failed to extract text from document');
          setFetchedContent('');
          return;
        }

        // Check character limit for extracted content
        if (result.text.length > MAX_TEXT_LENGTH) {
          setFetchError(`Extracted content exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit (${result.text.length.toLocaleString()} characters). Please try a shorter document or split it into multiple parts.`);
          setFetchedContent('');
          return;
        }

        // Set the fetched content
        setFetchedContent(result.text);
        setFetchedDocumentFile(selectedFile);
        setFetchError('');
        
        // Auto-fill title if empty
        if (!title.trim() && selectedFile!.name) {
          const nameWithoutExt = selectedFile!.name.replace(/\.[^/.]+$/, '');
          setTitle(nameWithoutExt);
          setFetchedTitle(nameWithoutExt);
        }

        showSuccessToast('Document text extracted successfully');
        return; // Stop here, user needs to click button again to save
      } catch (error) {
        console.error('Error extracting document text:', error);
        setFetchError('Failed to extract text from document. Please try again.');
        setFetchedContent('');
        return;
      } finally {
        setIsFetchingDocument(false);
        setLoading(false);
      }
    }

    // Step 2: If it's a link and content hasn't been fetched, fetch it first
    if (sourceType === 'link' && !fetchedContent.trim()) {
      if (!isValidHttpUrl(linkUrl)) {
        Alert.alert('Invalid URL', 'Please enter a valid HTTP or HTTPS URL');
        return;
      }

      setIsFetchingUrl(true);
      setFetchError('');
      setLoading(true);
      Keyboard.dismiss();

      try {
        const result = await fetchUrlContent(linkUrl);

        if (result.error) {
          setFetchError(result.error);
          setFetchedContent('');
          return;
        }

        // Check character limit for fetched content
        if (result.text.length > MAX_TEXT_LENGTH) {
          setFetchError(`Fetched content exceeds the ${MAX_TEXT_LENGTH.toLocaleString()} character limit (${result.text.toLocaleString()} characters). Please try a shorter URL or copy the content manually and split it into smaller parts.`);
          setFetchedContent('');
          return;
        }

        // Set the fetched content and title
        setFetchedContent(result.text);
        setFetchedUrl(linkUrl);
        setFetchError('');
        if (!title.trim() && result.title) {
          setTitle(result.title);
          setFetchedTitle(result.title);
        }

        showSuccessToast('Content fetched successfully');
        return; // Stop here, user needs to click button again to save
      } catch (error) {
        console.error('Error fetching URL:', error);
        setFetchError('Failed to fetch content from URL. Please try again.');
        setFetchedContent('');
        return;
      } finally {
        setIsFetchingUrl(false);
        setLoading(false);
      }
    }

    // Step 2: Save the content
    setLoading(true);
    setIsSaving(true);

    try {
      const userId = authService.getCurrentUserId();
      if (!userId) {
        Alert.alert('Error', 'Please sign in to continue');
        return;
      }

      const sourceId = uuidv4();
      let newSource: Partial<Source>;

      if (sourceType === 'text') {
        const contentResult = await localStorageService.storeTextContent(pasteText);

        await storageSettings.loadSettings();
        if (!storageSettings.isLocalOnly()) {
          const sourcePath = `${userId}/sources/${sourceId}.txt`;

          const { error: uploadError } = await supabase.storage
            .from('alma-uploads')
            .upload(sourcePath, pasteText, {
              contentType: 'text/plain',
              upsert: true,
            });

          if (uploadError) {
            console.error('❌ Failed to upload text content to cloud:', uploadError);
            throw uploadError;
          }
        }

        newSource = {
          id: sourceId,
          user_id: userId,
          title: title.trim() || 'Untitled',
          type: 'text',
          group_id: selectedGroupId, // Add group selection
          content_id: contentResult.contentId,
          is_ephemeral: false,
          created_at: new Date().toISOString(),
          last_opened_at: new Date().toISOString(),
          content_size: contentResult.size,
          sync_status: 'pending',
          retry_count: 0,
        };
      } else if (sourceType === 'link') {
        // Store fetched content from URL
        const contentResult = await localStorageService.storeTextContent(fetchedContent);

        await storageSettings.loadSettings();
        if (!storageSettings.isLocalOnly()) {
          const sourcePath = `${userId}/sources/${sourceId}.txt`;

          const { error: uploadError } = await supabase.storage
            .from('alma-uploads')
            .upload(sourcePath, fetchedContent, {
              contentType: 'text/plain',
              upsert: true,
            });

          if (uploadError) {
            console.error('❌ Failed to upload link content to cloud:', uploadError);
            throw uploadError;
          }
        }

        // Extract YouTube video ID if this is a YouTube URL
        let videoIdentifier: string | undefined;
        const isYouTube = isYouTubeUrl(linkUrl);
        if (isYouTube) {
          videoIdentifier = youtubeTranscriptionService.extractVideoId(linkUrl) || undefined;
          console.log('📹 [AddContent] Extracted YouTube video ID:', videoIdentifier);
        }

        newSource = {
          id: sourceId,
          user_id: userId,
          title: title.trim() || 'Untitled',
          type: 'url', // Keep as 'url', video_identifier will indicate if it's YouTube
          group_id: selectedGroupId, // Add group selection
          content_id: contentResult.contentId,
          video_identifier: videoIdentifier,
          original_url: normalizeUrl(linkUrl), // Store the normalized URL (with https://)
          webpage_title: fetchedContent.pageTitle || title, // Store page title from metadata
          favicon_url: fetchedContent.faviconUrl, // Store favicon URL
          is_ephemeral: false,
          created_at: new Date().toISOString(),
          last_opened_at: new Date().toISOString(),
          content_size: contentResult.size,
          sync_status: 'pending',
          retry_count: 0,
        };

        console.log('💾 [AddContent] Created source with:', {
          type: newSource.type,
          video_identifier: newSource.video_identifier,
          title: newSource.title,
        });
      } else if (sourceType === 'document') {
        // Store extracted text from document
        const contentResult = await localStorageService.storeTextContent(fetchedContent);

        // Store the original document file
        let documentResult;
        try {
          documentResult = await localStorageService.storeDocumentContent(
            selectedFile!.uri,
            selectedFile!.mimeType || 'application/pdf'
          );
        } catch (storageError: any) {
          const errorMsg = storageError?.message || '';
          console.log('📄 [AddContent] Document storage error:', errorMsg);

          // Handle duplicate file error
          if (errorMsg.startsWith('DUPLICATE_FILE:')) {
            const parts = errorMsg.split(':');
            const contentId = parts[1];
            console.log('📄 [AddContent] Duplicate document detected, contentId:', contentId);

            // Find all existing sources with this document content ID
            let existingSources: any[] = [];
            try {
              existingSources = await localStorageService.findSourcesByDocumentContentId(contentId);
              console.log('📄 [AddContent] Found existing sources:', existingSources.length);
            } catch (err) {
              console.warn('📄 [AddContent] Could not find existing sources:', err);
              existingSources = [];
            }

            // Show duplicate alert and wait for user choice
            const duplicateData = {
              contentId,
              existingSources,
              fileUri: selectedFile!.uri,
              fileName: title.trim() || selectedFile!.name || 'Untitled Document',
            };
            console.log('📄 [AddContent] Duplicate data:', duplicateData);
            setDuplicateInfo(duplicateData);

            console.log('📄 [AddContent] Setting duplicate alert to true');
            setShowDuplicateAlert(true);
            setLoading(false);
            setIsSaving(false);
            return; // Wait for user to choose an option
          }

          // Re-throw other errors
          throw storageError;
        }

        await storageSettings.loadSettings();
        if (!storageSettings.isLocalOnly()) {
          // Upload only the extracted text to cloud (not the original document file)
          const sourcePath = `${userId}/sources/${sourceId}.txt`;

          const { error: uploadError } = await supabase.storage
            .from('alma-uploads')
            .upload(sourcePath, fetchedContent, {
              contentType: 'text/plain',
              upsert: true,
            });

          if (uploadError) {
            console.error('❌ Failed to upload document content to cloud:', uploadError);
            throw uploadError;
          }
        }

        newSource = {
          id: sourceId,
          user_id: userId,
          title: title.trim() || 'Untitled',
          type: 'text', // Store as text type since we only save the extracted text
          group_id: selectedGroupId, // Add group selection
          content_id: contentResult.contentId,
          document_content_id: documentResult.contentId,
          document_mime_type: documentResult.mimeType,
          original_document_filename: selectedFile!.name,
          is_ephemeral: false,
          created_at: new Date().toISOString(),
          last_opened_at: new Date().toISOString(),
          content_size: contentResult.size,
          sync_status: 'pending',
          retry_count: 0,
        };
      } else if (sourceType === 'audio') {
        if (!selectedFile?.uri) {
          throw new Error('No file selected');
        }

        let audioContent;
        try {
          audioContent = await localStorageService.storeAudioContent(selectedFile.uri);
        } catch (storageError: any) {
          const errorMsg = storageError?.message || '';
          console.log('🎵 [AddContent] Storage error:', errorMsg);

          // Handle duplicate file error
          if (errorMsg.startsWith('DUPLICATE_FILE:')) {
            const parts = errorMsg.split(':');
            const contentId = parts[1];
            console.log('🎵 [AddContent] Duplicate detected, contentId:', contentId);

            // Find all existing sources with this audio content ID
            let existingSources: any[] = [];
            try {
              existingSources = await localStorageService.findSourcesByAudioContentId(contentId);
              console.log('🎵 [AddContent] Found existing sources:', existingSources.length);
            } catch (err) {
              console.warn('🎵 [AddContent] Could not find existing sources:', err);
              existingSources = [];
            }

            // Show duplicate alert and wait for user choice
            const duplicateData = {
              contentId,
              existingSources,
              fileUri: selectedFile.uri,
              fileName: title.trim() || selectedFile.name || 'Untitled Audio',
            };
            console.log('🎵 [AddContent] Duplicate data:', duplicateData);
            setDuplicateInfo(duplicateData);

            console.log('🎵 [AddContent] Setting duplicate alert to true');
            setShowDuplicateAlert(true);
            setLoading(false);
            setIsSaving(false);
            return; // Wait for user to choose an option
          }

          // Re-throw other errors
          throw storageError;
        }

        newSource = {
          id: sourceId,
          user_id: userId,
          title: title.trim() || selectedFile.name || 'Untitled Audio',
          type: 'audio',
          group_id: selectedGroupId, // Add group selection
          audio_content_id: audioContent.contentId,
          is_ephemeral: false,
          created_at: new Date().toISOString(),
          last_opened_at: new Date().toISOString(),
          audio_size: audioContent.size,
          sync_status: 'pending',
          retry_count: 0,
        };
      }

      if (sourceType === 'photo') {
        // Handle photo source type
        if (!selectedPhotos || selectedPhotos.length === 0) {
          throw new Error('No photos selected');
        }

        setIsCompressingPhotos(true);

        try {
          // Compress and store all photos
          const photoContentIds: string[] = [];
          const compressedPhotos: { uri: string; size: number }[] = [];

          for (const photo of selectedPhotos) {
            const compressed = await compressImage(photo.uri);
            compressedPhotos.push({
              uri: compressed.uri,
              size: compressed.width * compressed.height,
            });
          }

          // Store each compressed photo
          for (const compressedPhoto of compressedPhotos) {
            try {
              const photoResult = await localStorageService.storePhotoContent(
                compressedPhoto.uri,
                'image/jpeg'
              );
              photoContentIds.push(photoResult.contentId);
            } catch (storageError: any) {
              const errorMsg = storageError?.message || '';
              console.log('📸 [AddContent] Photo storage error:', errorMsg);

              // Handle duplicate file error
              if (errorMsg.startsWith('DUPLICATE_FILE:')) {
                const parts = errorMsg.split(':');
                const contentId = parts[1];
                console.log('📸 [AddContent] Duplicate photo detected, contentId:', contentId);

                // Reuse the existing content ID instead of trying to store again
                photoContentIds.push(contentId);
                console.log('📸 [AddContent] Reusing duplicate photo:', contentId);
              } else {
                // Re-throw other errors
                throw storageError;
              }
            }
          }

          newSource = {
            id: sourceId,
            user_id: userId,
            title: title.trim() || 'Untitled Photos',
            type: 'photo',
            group_id: selectedGroupId,
            photo_content_ids: photoContentIds,
            is_ephemeral: false,
            created_at: new Date().toISOString(),
            last_opened_at: new Date().toISOString(),
            sync_status: 'pending',
            retry_count: 0,
          };
        } finally {
          setIsCompressingPhotos(false);
        }
      }

      await localStorageService.saveSourceMetadata(newSource);

      // Increment usage counter for photo sources (client-side tracking)
      // Only increment when online - offline sources will increment when they sync
      if (sourceType === 'photo') {
        try {
          const success = await incrementUsage('photo_source');
          if (success) {
            console.log('📊 Photo source usage incremented');
          } else {
            console.warn('📊 Photo source limit reached (should have been caught earlier)');
          }
        } catch (error) {
          // Network error (offline) - counter will increment when source syncs to cloud
          console.log('📊 Photo source created offline, will count when synced');
        }
      }

      const storageConfig = await storageSettings.loadSettings();
      if (storageConfig.mode === 'cloud') {
        // For audio files, check upload policy before adding to sync queue
        if (sourceType === 'audio' && selectedFile?.size) {
          const action = await getUploadAction(selectedFile.size);

          if (action === 'wait-for-wifi') {
            console.log('📡 Upload policy: waiting for WiFi');
            setShowUploadQueuedAlert(true);
          } else if (action === 'show-prompt') {
            console.log('📡 Showing upload policy prompt');
            return new Promise<void>((resolve) => {
              showUploadPolicyPrompt(selectedFile.size, async (policy) => {
                console.log(`📡 User chose policy: ${policy}`);
                await saveUploadPolicy(policy);

                if (policy !== 'wifi-only') {
                  // Only add to queue if not wifi-only
                  await syncQueue.addToQueue(newSource, 5);
                } else {
                  setShowUploadQueuedAlert(true);
                }
                resolve();
              });
            });
          }
        }

        // Add to queue (for non-audio files or if no policy issue)
        if (sourceType !== 'audio' || !selectedFile?.size) {
          await syncQueue.addToQueue(newSource, 5);
        }
      }

      Keyboard.dismiss();
      resetForm();

      const createdSource = newSource as Source;

      // Mark that user created their first source (for onboarding)
      await onboardingService.markFirstSourceCreated();

      showSuccessToast('Added to your library');
      navigateToSource(createdSource);
    } catch (error) {
      console.error('Failed to create source locally:', error);
      Alert.alert('Error', 'Unable to save. Please try again.');
    } finally {
      setLoading(false);
      setIsSaving(false);
    }
  }, [
    navigateToSource,
    navigation,
    pasteText,
    showSuccessToast,
    selectedFile,
    sourceType,
    title,
    linkUrl,
    isSaving,
    fetchedContent,
    selectedPhotos,
  ]);

  const showDocumentPicker = useCallback(() => {
    if (sourceType === 'document') {
      pickDocumentFile();
    } else {
      pickAudioFile();
    }
  }, [pickAudioFile, pickDocumentFile, sourceType]);

  const handleDuplicateCancel = () => {
    console.log(`User cancelled duplicate ${sourceType === 'document' ? 'document' : 'recording'}`);
    setShowDuplicateAlert(false);
    setDuplicateInfo(null);
    // File is discarded
  };

  const handleDuplicateKeepBoth = async () => {
    if (!duplicateInfo) return;

    try {
      setLoading(true);
      setIsSaving(true);

      // Recover the manifest for the duplicate file
      console.log(`📦 [AddContent] Recovering duplicate file for keep both:`, duplicateInfo.contentId);
      const contentDir = `${Paths.document.uri}content/`;
      const filePath = `${contentDir}${duplicateInfo.contentId}`;
      const recovered = await contentStorage.recoverDuplicateFile(duplicateInfo.contentId, filePath).catch(() => null);
      if (!recovered) {
        console.warn('📦 [AddContent] Recovery failed, but proceeding with source creation');
      }

      const userId = authService.getCurrentUserId();
      if (!userId) throw new Error('You must be logged in');

      const sourceId = uuidv4();

      let newSource: Partial<Source>;

      if (sourceType === 'document') {
        // For documents, also store the extracted text
        const contentResult = await localStorageService.storeTextContent(fetchedContent);

        await storageSettings.loadSettings();
        if (!storageSettings.isLocalOnly()) {
          // Upload only the extracted text to cloud
          const sourcePath = `${userId}/sources/${sourceId}.txt`;
          const { error: uploadError } = await supabase.storage
            .from('alma-uploads')
            .upload(sourcePath, fetchedContent, {
              contentType: 'text/plain',
              upsert: true,
            });

          if (uploadError) {
            console.error('❌ Failed to upload duplicate document content to cloud:', uploadError);
            throw uploadError;
          }
        }

        newSource = {
          id: sourceId,
          user_id: userId,
          title: duplicateInfo.fileName,
          type: 'text',
          group_id: selectedGroupId, // Add group selection
          content_id: contentResult.contentId,
          document_content_id: duplicateInfo.contentId,
          document_mime_type: selectedFile?.mimeType || 'application/pdf',
          is_ephemeral: false,
          created_at: new Date().toISOString(),
          last_opened_at: new Date().toISOString(),
          content_size: contentResult.size,
          sync_status: 'pending',
          retry_count: 0,
        };
      } else {
        // Audio source
        newSource = {
          id: sourceId,
          user_id: userId,
          title: duplicateInfo.fileName,
          type: 'audio',
          group_id: selectedGroupId, // Add group selection
          audio_content_id: duplicateInfo.contentId,
          is_ephemeral: false,
          created_at: new Date().toISOString(),
          last_opened_at: new Date().toISOString(),
          sync_status: 'pending',
          retry_count: 0,
        };
      }

      await localStorageService.saveSourceMetadata(newSource);

      const storageConfig = await storageSettings.loadSettings();
      if (storageConfig.mode === 'cloud') {
        // Check upload policy only for audio files (documents are not uploaded)
        if (sourceType === 'audio') {
          const fileSize = duplicateInfo?.fileUri ? (await contentStorage.getContentInfo(duplicateInfo.contentId))?.size : 0;
          if (fileSize) {
            const action = await getUploadAction(fileSize);

            if (action === 'wait-for-wifi') {
              console.log('📡 Upload policy: waiting for WiFi');
              setShowUploadQueuedAlert(true);
            } else if (action === 'show-prompt') {
              console.log('📡 Showing upload policy prompt');
              return new Promise<void>((resolve) => {
                showUploadPolicyPrompt(fileSize, async (policy) => {
                  console.log(`📡 User chose policy: ${policy}`);
                  await saveUploadPolicy(policy);

                  if (policy !== 'wifi-only') {
                    // Only add to queue if not wifi-only
                    await syncQueue.addToQueue(newSource, 5);
                  } else {
                    setShowUploadQueuedAlert(true);
                  }

                  setShowDuplicateAlert(false);
                  setDuplicateInfo(null);
                  resetForm();

                  const createdSource = newSource as Source;
                  showSuccessToast('Added to your library');
                  navigateToSource(createdSource);
                  resolve();
                });
              });
            }
          }

          // Add to queue if no policy issue (audio only)
          await syncQueue.addToQueue(newSource, 5);
        } else {
          // For documents, add to queue (only text content is synced)
          await syncQueue.addToQueue(newSource, 5);
        }
      }

      setShowDuplicateAlert(false);
      setDuplicateInfo(null);
      resetForm();

      const createdSource = newSource as Source;
      showSuccessToast('Added to your library');
      navigateToSource(createdSource);
    } catch (error) {
      console.error('Failed to save recording:', error);
      Alert.alert('Error', 'Unable to save. Please try again.');
    } finally {
      setLoading(false);
      setIsSaving(false);
    }
  };

  const isSaveDisabled =
    (sourceType === 'text' && (!pasteText.trim() || pasteText.length > MAX_TEXT_LENGTH)) ||
    (sourceType === 'link' && (!linkUrl.trim() || fetchedContent.length > MAX_TEXT_LENGTH)) ||
    (sourceType === 'document' && (!selectedFile || fetchedContent.length > MAX_TEXT_LENGTH)) ||
    (sourceType === 'audio' && !selectedFile) ||
    (sourceType === 'photo' && selectedPhotos.length === 0) ||
    !title.trim();

  const getButtonText = () => {
    if (loading || isSaving) {
      if (sourceType === 'link' && isFetchingUrl) {
        return 'Fetching...';
      }
      if (sourceType === 'document' && isFetchingDocument) {
        return 'Extracting...';
      }
      if (sourceType === 'photo' && isCompressingPhotos) {
        return 'Processing...';
      }
      return 'Saving…';
    }

    if (sourceType === 'link') {
      if (fetchError.trim()) {
        return 'Retry Fetch';
      }
      // Check if URL has changed since fetch
      if (!fetchedContent.trim() || linkUrl.trim() !== fetchedUrl.trim()) {
        return 'Fetch Content';
      }
      return 'Add Content';
    }

    if (sourceType === 'document') {
      if (fetchError.trim()) {
        return 'Retry Extract';
      }
      // Check if document has been selected and content extracted
      if (!selectedFile || !fetchedContent.trim() || (fetchedDocumentFile && fetchedDocumentFile.uri !== selectedFile.uri)) {
        return 'Extract Text';
      }
      return 'Add Content';
    }

    if (sourceType === 'photo') {
      return 'Add Content';
    }

    return 'Add Content';
  };

  return (
    <>
      <SafeAreaView style={styles.modernModalSafeArea} edges={['top']}>
        <View style={styles.modernModalOverlay}>
        {showSuccessBanner && (
          <Animated.View
            entering={FadeInDown.duration(220)}
            exiting={FadeOutUp.duration(160)}
            style={[
              styles.successBanner,
              { top: 16 },
            ]}
          >
            <View style={styles.successIconWrapper}>
              <Ionicons name="checkmark-circle" size={22} color="#00343C" />
            </View>
            <Text style={styles.successBannerText}>{successMessage}</Text>
          </Animated.View>
        )}

        <View style={styles.headerContainer}>
          <View style={styles.backButtonContainer}>
            <BackButton onPress={handleBack} />
          </View>
          <Text style={styles.headerTitle}>Add Content</Text>
        </View>

        <KeyboardAvoidingView
          style={styles.keyboardAwareContent}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          keyboardVerticalOffset={Platform.OS === 'ios' ? 0 : 0}
        >
          <ScrollView
            ref={scrollViewRef}
            style={styles.modernModalContent}
            contentContainerStyle={styles.modernModalScrollContent}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            <View style={styles.typeSelectorGrid}>
              <TouchableOpacity
                style={[styles.typeCard, sourceType === 'text' && styles.typeCardActive]}
                onPress={() => setSourceType('text')}
                activeOpacity={0.7}
              >
                <View style={[styles.typeCardIconWrapper, sourceType === 'text' && styles.typeCardIconWrapperActive]}>
                  <Ionicons
                    name="create-outline"
                    size={24}
                    color={sourceType === 'text' ? '#FFFFFF' : '#98DDE4'}
                  />
                </View>
                <Text style={[styles.typeCardTitle, sourceType === 'text' && styles.typeCardTitleActive]}>
                  Text
                </Text>
                <Text style={[styles.typeCardSubtitle, sourceType === 'text' && styles.typeCardSubtitleActive]}>Paste or type</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.typeCard, sourceType === 'link' && styles.typeCardActive]}
                onPress={() => setSourceType('link')}
                activeOpacity={0.7}
              >
                <View style={[styles.typeCardIconWrapper, sourceType === 'link' && styles.typeCardIconWrapperActive]}>
                  <Ionicons
                    name="link"
                    size={24}
                    color={sourceType === 'link' ? '#FFFFFF' : '#98DDE4'}
                  />
                </View>
                <Text style={[styles.typeCardTitle, sourceType === 'link' && styles.typeCardTitleActive]}>
                  Link
                </Text>
                <Text style={[styles.typeCardSubtitle, sourceType === 'link' && styles.typeCardSubtitleActive]}>YouTube • Web</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.typeCard, sourceType === 'document' && styles.typeCardActive]}
                onPress={() => setSourceType('document')}
                activeOpacity={0.7}
              >
                <View
                  style={[styles.typeCardIconWrapper, sourceType === 'document' && styles.typeCardIconWrapperActive]}
                >
                  <Ionicons
                    name="document"
                    size={24}
                    color={sourceType === 'document' ? '#FFFFFF' : '#98DDE4'}
                  />
                </View>
                <Text style={[styles.typeCardTitle, sourceType === 'document' && styles.typeCardTitleActive]}>
                  Document
                </Text>
                <Text style={[styles.typeCardSubtitle, sourceType === 'document' && styles.typeCardSubtitleActive]}>Import slides, PDFs, etc.</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.typeCard, sourceType === 'audio' && styles.typeCardActive]}
                onPress={() => setSourceType('audio')}
                activeOpacity={0.7}
              >
                <View style={[styles.typeCardIconWrapper, sourceType === 'audio' && styles.typeCardIconWrapperActive]}>
                  <Ionicons
                    name="musical-notes"
                    size={24}
                    color={sourceType === 'audio' ? '#FFFFFF' : '#98DDE4'}
                  />
                </View>
                <Text style={[styles.typeCardTitle, sourceType === 'audio' && styles.typeCardTitleActive]}>
                  Audio
                </Text>
                <Text style={[styles.typeCardSubtitle, sourceType === 'audio' && styles.typeCardSubtitleActive]}>Import recordings</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.typeCard, sourceType === 'photo' && styles.typeCardActive]}
                onPress={() => setSourceType('photo')}
                activeOpacity={0.7}
              >
                <View style={[styles.typeCardIconWrapper, sourceType === 'photo' && styles.typeCardIconWrapperActive]}>
                  <Ionicons
                    name="image"
                    size={24}
                    color={sourceType === 'photo' ? '#FFFFFF' : '#98DDE4'}
                  />
                </View>
                <Text style={[styles.typeCardTitle, sourceType === 'photo' && styles.typeCardTitleActive]}>
                  Photo
                </Text>
                <Text style={[styles.typeCardSubtitle, sourceType === 'photo' && styles.typeCardSubtitleActive]}>Take or upload</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.inputFormsContainer}>
              <Animated.View entering={FadeInDown.delay(100).duration(400)} style={styles.modernInputSection}>
                <View style={styles.modernInputHeader}>
                  <Ionicons name="create-outline" size={18} color="#98DDE4" />
                  <Text style={styles.modernInputLabel}>TITLE</Text>
                </View>
                <View style={styles.modernInputWrapper}>
                  <TextInput
                    ref={titleInputRef}
                    style={styles.modernTextInput}
                    value={title}
                    onChangeText={setTitle}
                    placeholder="Enter a title"
                    placeholderTextColor="rgba(255, 255, 255, 0.3)"
                    autoCapitalize="sentences"
                    inputAccessoryViewID={Platform.OS === 'ios' ? TITLE_INPUT_ACCESSORY_ID : undefined}
                    onFocus={() => scrollToInput(titleInputRef)}
                  />
                </View>
              </Animated.View>

              {/* Group Selection */}
              <Animated.View entering={FadeInDown.delay(150).duration(400)} style={styles.modernInputSection}>
                <View style={styles.modernInputHeader}>
                  <Ionicons name="albums-outline" size={18} color="#98DDE4" />
                  <Text style={styles.modernInputLabel}>ADD GROUP</Text>
                </View>
                <GroupSelector
                  groups={groups}
                  selectedGroupId={selectedGroupId}
                  onSelect={setSelectedGroupId}
                  onCreateGroup={() => setGroupManagementVisible(true)}
                />
              </Animated.View>

              {sourceType === 'text' && (
                <Animated.View entering={FadeInDown.delay(200).duration(400)} style={styles.modernInputSection}>
                  <View style={styles.modernInputHeader}>
                    <Ionicons name="document-text-outline" size={18} color="#98DDE4" />
                    <Text style={styles.modernInputLabel}>CONTENT</Text>
                    <View style={styles.modernQuickActions}>
                      <TouchableOpacity style={styles.modernQuickActionBtn} onPress={pasteFromClipboard}>
                        <Ionicons name="clipboard-outline" size={14} color="#98DDE4" />
                        <Text style={styles.modernQuickActionText}>Paste</Text>
                      </TouchableOpacity>
                      {pasteText.length > 0 && (
                        <TouchableOpacity
                          style={[styles.modernQuickActionBtn, styles.modernClearBtn]}
                          onPress={clearTextContent}
                        >
                          <Ionicons name="close-circle-outline" size={14} color="#FF6B6B" />
                          <Text style={[styles.modernQuickActionText, styles.modernClearText]}>Clear</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                    <View style={[styles.modernInputWrapper, styles.modernTextAreaWrapper]}>
                    <TextInput
                      ref={contentInputRef}
                      style={[styles.modernTextInput, styles.modernTextArea]}
                      value={pasteText}
                      onChangeText={setPasteText}
                      placeholder="Paste or type your content here..."
                      placeholderTextColor="rgba(255, 255, 255, 0.3)"
                      multiline
                      textAlignVertical="top"
                      autoCapitalize="sentences"
                      inputAccessoryViewID={Platform.OS === 'ios' ? CONTENT_INPUT_ACCESSORY_ID : undefined}
                      blurOnSubmit={false}
                      onFocus={() => scrollToInput(contentInputRef)}
                    />
                </View>
                  <View style={styles.modernInputFooter}>
                    <Ionicons
                      name="text-outline"
                      size={12}
                      color={pasteText.length > MAX_TEXT_LENGTH * 0.9 ? "#FF6B6B" : "rgba(255, 255, 255, 0.4)"}
                    />
                    <Text style={[
                      styles.modernCharCount,
                      pasteText.length > MAX_TEXT_LENGTH * 0.9 && styles.modernCharCountWarning
                    ]}>
                      {pasteText.length.toLocaleString()} / {MAX_TEXT_LENGTH.toLocaleString()} characters
                      {pasteText.length > MAX_TEXT_LENGTH && ' (EXCEEDS LIMIT)'}
                    </Text>
                  </View>

                  {pasteText.length > MAX_TEXT_LENGTH * 0.8 && (
                    <View style={[
                      styles.modernInputFooter,
                      styles.textLimitWarningBox,
                      pasteText.length > MAX_TEXT_LENGTH && styles.textLimitErrorBox
                    ]}>
                      <Ionicons
                        name={pasteText.length > MAX_TEXT_LENGTH ? "alert-circle" : "information-circle-outline"}
                        size={14}
                        color={pasteText.length > MAX_TEXT_LENGTH ? "#FF6B6B" : "#FF9500"}
                      />
                      <Text style={[
                        styles.textLimitWarningText,
                        pasteText.length > MAX_TEXT_LENGTH && styles.textLimitErrorText
                      ]}>
                        {pasteText.length > MAX_TEXT_LENGTH
                          ? `Text exceeds ${MAX_TEXT_LENGTH.toLocaleString()} character limit. Please reduce content.`
                          : `Approaching ${MAX_TEXT_LENGTH.toLocaleString()} character limit. ${(MAX_TEXT_LENGTH - pasteText.length).toLocaleString()} characters remaining.`
                        }
                      </Text>
                    </View>
                  )}
                </Animated.View>
              )}

              {sourceType === 'link' && (
                <Animated.View entering={FadeInDown.delay(200).duration(400)} style={styles.modernInputSection}>
                  <View style={styles.modernInputHeader}>
                    <Ionicons name="link-outline" size={18} color="#98DDE4" />
                    <Text style={styles.modernInputLabel}>URL</Text>
                    <View style={styles.modernQuickActions}>
                      <TouchableOpacity style={styles.modernQuickActionBtn} onPress={pasteUrlFromClipboard}>
                        <Ionicons name="clipboard-outline" size={14} color="#98DDE4" />
                        <Text style={styles.modernQuickActionText}>Paste</Text>
                      </TouchableOpacity>
                      {linkUrl.length > 0 && (
                        <TouchableOpacity
                          style={[styles.modernQuickActionBtn, styles.modernClearBtn]}
                          onPress={clearUrl}
                        >
                          <Ionicons name="close-circle-outline" size={14} color="#FF6B6B" />
                          <Text style={[styles.modernQuickActionText, styles.modernClearText]}>Clear</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                  <View style={styles.modernInputWrapper}>
                    <Ionicons
                      name="globe-outline"
                      size={16}
                      color="rgba(255, 255, 255, 0.4)"
                      style={styles.modernInputIcon}
                    />
                    <TextInput
                      style={[styles.modernTextInput, styles.modernInputWithIcon]}
                      value={linkUrl}
                      onChangeText={setLinkUrl}
                      placeholder="https://example.com"
                      placeholderTextColor="rgba(255, 255, 255, 0.3)"
                      autoCapitalize="none"
                      autoCorrect={false}
                      keyboardType="url"
                      inputAccessoryViewID={Platform.OS === 'ios' ? CONTENT_INPUT_ACCESSORY_ID : undefined}
                    />
                  </View>

                  {isYouTubeUrl(linkUrl) && linkUrl.trim() && (
                    <Animated.View entering={FadeInDown.duration(300)} style={styles.modernYoutubeBadge}>
                      <View style={styles.modernYoutubeIconWrapper}>
                        <Ionicons name="logo-youtube" size={16} color="#FF0000" />
                      </View>
                      <Text style={styles.modernYoutubeBadgeText}>YouTube video detected</Text>
                    </Animated.View>
                  )}

                  {fetchedContent.trim() && (
                    <Animated.View entering={FadeInDown.duration(300)} style={styles.fetchedContentPreview}>
                      <View style={styles.modernInputHeader}>
                        <Ionicons name="document-text-outline" size={16} color="#98DDE4" />
                        <Text style={[styles.modernInputLabel, { fontSize: 10 }]}>FETCHED CONTENT PREVIEW</Text>
                      </View>
                      <Text style={styles.fetchedContentText} numberOfLines={4}>
                        {fetchedContent}
                      </Text>
                      <View style={styles.modernInputFooter}>
                        <Ionicons
                          name="text-outline"
                          size={12}
                          color={fetchedContent.length > MAX_TEXT_LENGTH * 0.9 ? "#FF6B6B" : "rgba(255, 255, 255, 0.4)"}
                        />
                        <Text style={[
                          styles.modernCharCount,
                          fetchedContent.length > MAX_TEXT_LENGTH * 0.9 && styles.modernCharCountWarning
                        ]}>
                          {fetchedContent.length.toLocaleString()} / {MAX_TEXT_LENGTH.toLocaleString()} characters
                          {fetchedContent.length > MAX_TEXT_LENGTH && ' (EXCEEDS LIMIT)'}
                        </Text>
                      </View>

                      {fetchedContent.length > MAX_TEXT_LENGTH * 0.8 && (
                        <View style={[
                          styles.modernInputFooter,
                          styles.textLimitWarningBox,
                          fetchedContent.length > MAX_TEXT_LENGTH && styles.textLimitErrorBox
                        ]}>
                          <Ionicons
                            name={fetchedContent.length > MAX_TEXT_LENGTH ? "alert-circle" : "information-circle-outline"}
                            size={14}
                            color={fetchedContent.length > MAX_TEXT_LENGTH ? "#FF6B6B" : "#FF9500"}
                          />
                          <Text style={[
                            styles.textLimitWarningText,
                            fetchedContent.length > MAX_TEXT_LENGTH && styles.textLimitErrorText
                          ]}>
                            {fetchedContent.length > MAX_TEXT_LENGTH
                              ? `Content exceeds ${MAX_TEXT_LENGTH.toLocaleString()} character limit and cannot be saved.`
                              : `Large content detected: ${(MAX_TEXT_LENGTH - fetchedContent.length).toLocaleString()} characters remaining.`
                            }
                          </Text>
                        </View>
                      )}
                    </Animated.View>
                  )}

                  {fetchError.trim() && (
                    <Animated.View entering={FadeInDown.duration(300)} style={styles.fetchErrorPreview}>
                      <View style={styles.modernInputHeader}>
                        <Ionicons name="alert-circle-outline" size={16} color="#FF6B6B" />
                        <Text style={[styles.modernInputLabel, { fontSize: 10, color: '#FF6B6B' }]}>FETCH FAILED</Text>
                      </View>
                      <Text style={styles.fetchErrorText}>
                        {fetchError}
                      </Text>
                      <Text style={styles.fetchErrorHint}>
                        Tip: Copy the webpage content and use the Text source type instead.
                      </Text>
                    </Animated.View>
                  )}

                  <View style={styles.linkInfoBox}>
                    <Ionicons
                      name="information-circle-outline"
                      size={16}
                      color="rgba(152, 221, 228, 0.9)"
                      style={styles.linkInfoIcon}
                    />
                    <Text style={styles.linkInfoText}>
                      {!linkUrl.trim()
                        ? 'Enter a YouTube link to get a transcript, or a webpage URL to extract its contents.'
                        : isYouTubeUrl(linkUrl)
                        ? 'The transcript will be extracted from this YouTube video.'
                        : 'An attempt will be made to extract the main text content from this webpage.'}
                    </Text>
                  </View>
                </Animated.View>
              )}

              {(sourceType === 'document' || sourceType === 'audio') && (
                <Animated.View entering={FadeInDown.delay(200).duration(400)} style={styles.modernInputSection}>
                  <View style={styles.modernInputHeader}>
                    <Ionicons
                      name={sourceType === 'audio' ? 'musical-notes-outline' : 'document-outline'}
                      size={18}
                      color="#98DDE4"
                    />
                    <Text style={styles.modernInputLabel}>
                      {sourceType === 'audio' ? 'AUDIO FILE' : 'DOCUMENT FILE'}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.modernFilePickerButton}
                    onPress={showDocumentPicker}
                    activeOpacity={0.7}
                  >
                    <View style={styles.modernFilePickerContent}>
                      <View style={styles.modernFileIconWrapper}>
                        <Ionicons
                          name={selectedFile ? (sourceType === 'audio' ? 'musical-notes' : 'document') : 'cloud-upload-outline'}
                          size={32}
                          color="#98DDE4"
                        />
                      </View>
                      <View style={styles.modernFilePickerTextWrapper}>
                        <Text style={styles.modernFilePickerTitle}>
                          {selectedFile
                            ? selectedFile.name
                            : sourceType === 'audio'
                            ? 'Choose Audio File'
                            : 'Choose Document'}
                        </Text>
                        {selectedFile && (
                          <Text style={styles.modernFilePickerSubtitle}>
                            {((selectedFile.size || 0) / (1024 * 1024)).toFixed(2)} MB
                          </Text>
                        )}
                        {!selectedFile && (
                          <Text style={styles.modernFilePickerSubtitle}>
                            {sourceType === 'audio'
                              ? 'MP3, M4A, WAV, AAC (max 100MB)'
                              : 'PDF, DOCX, TXT, PPTX (max 50MB)'}
                          </Text>
                        )}
                      </View>
                      <Ionicons name="chevron-forward" size={20} color="rgba(255, 255, 255, 0.3)" />
                    </View>
                  </TouchableOpacity>

                  {sourceType === 'document' && (
                    <View style={styles.modernFormatBadges}>
                      <View style={styles.modernFormatBadge}>
                        <Text style={styles.modernFormatBadgeText}>PDF</Text>
                      </View>
                      <View style={styles.modernFormatBadge}>
                        <Text style={styles.modernFormatBadgeText}>DOCX</Text>
                      </View>
                      <View style={styles.modernFormatBadge}>
                        <Text style={styles.modernFormatBadgeText}>TXT</Text>
                      </View>
                      <View style={styles.modernFormatBadge}>
                        <Text style={styles.modernFormatBadgeText}>PPTX</Text>
                      </View>
                    </View>
                  )}

                  {sourceType === 'document' && fetchedContent.trim() && (
                    <Animated.View entering={FadeInDown.duration(300)} style={styles.fetchedContentPreview}>
                      <View style={styles.modernInputHeader}>
                        <Ionicons name="document-text-outline" size={16} color="#98DDE4" />
                        <Text style={[styles.modernInputLabel, { fontSize: 10 }]}>EXTRACTED TEXT PREVIEW</Text>
                      </View>
                      <Text style={styles.fetchedContentText} numberOfLines={4}>
                        {fetchedContent}
                      </Text>
                      <View style={styles.modernInputFooter}>
                        <Ionicons
                          name="text-outline"
                          size={12}
                          color={fetchedContent.length > MAX_TEXT_LENGTH * 0.9 ? "#FF6B6B" : "rgba(255, 255, 255, 0.4)"}
                        />
                        <Text style={[
                          styles.modernCharCount,
                          fetchedContent.length > MAX_TEXT_LENGTH * 0.9 && styles.modernCharCountWarning
                        ]}>
                          {fetchedContent.length.toLocaleString()} / {MAX_TEXT_LENGTH.toLocaleString()} characters
                          {fetchedContent.length > MAX_TEXT_LENGTH && ' (EXCEEDS LIMIT)'}
                        </Text>
                      </View>

                      {fetchedContent.length > MAX_TEXT_LENGTH * 0.8 && (
                        <View style={[
                          styles.modernInputFooter,
                          styles.textLimitWarningBox,
                          fetchedContent.length > MAX_TEXT_LENGTH && styles.textLimitErrorBox
                        ]}>
                          <Ionicons
                            name={fetchedContent.length > MAX_TEXT_LENGTH ? "alert-circle" : "information-circle-outline"}
                            size={14}
                            color={fetchedContent.length > MAX_TEXT_LENGTH ? "#FF6B6B" : "#FF9500"}
                          />
                          <Text style={[
                            styles.textLimitWarningText,
                            fetchedContent.length > MAX_TEXT_LENGTH && styles.textLimitErrorText
                          ]}>
                            {fetchedContent.length > MAX_TEXT_LENGTH
                              ? `Content exceeds ${MAX_TEXT_LENGTH.toLocaleString()} character limit and cannot be saved.`
                              : `Large content detected: ${(MAX_TEXT_LENGTH - fetchedContent.length).toLocaleString()} characters remaining.`
                            }
                          </Text>
                        </View>
                      )}
                    </Animated.View>
                  )}

                  {sourceType === 'document' && fetchError.trim() && (
                    <Animated.View entering={FadeInDown.duration(300)} style={styles.fetchErrorPreview}>
                      <View style={styles.modernInputHeader}>
                        <Ionicons name="alert-circle-outline" size={16} color="#FF6B6B" />
                        <Text style={[styles.modernInputLabel, { fontSize: 10, color: '#FF6B6B' }]}>EXTRACTION FAILED</Text>
                      </View>
                      <Text style={styles.fetchErrorText}>
                        {fetchError}
                      </Text>
                      <Text style={styles.fetchErrorHint}>
                        Tip: Try a different document format or copy the text manually.
                      </Text>
                    </Animated.View>
                  )}
                </Animated.View>
              )}

              {sourceType === 'photo' && (
                <Animated.View entering={FadeInDown.delay(200).duration(400)} style={styles.modernInputSection}>
                  <View style={styles.modernInputHeader}>
                    <Ionicons name="image-outline" size={18} color="#98DDE4" />
                    <Text style={styles.modernInputLabel}>PHOTOS ({selectedPhotos.length}/4)</Text>
                  </View>

                  <View style={styles.photoButtonsContainer}>
                    <TouchableOpacity
                      style={styles.photoActionButton}
                      onPress={takePhoto}
                      activeOpacity={0.7}
                    >
                      <Ionicons name="camera-outline" size={24} color="#98DDE4" />
                      <Text style={styles.photoActionButtonText}>Take Photo</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.photoActionButton}
                      onPress={pickPhotos}
                      activeOpacity={0.7}
                    >
                      <Ionicons name="images-outline" size={24} color="#98DDE4" />
                      <Text style={styles.photoActionButtonText}>Pick Photos</Text>
                    </TouchableOpacity>
                  </View>

                  {selectedPhotos.length > 0 && (
                    <View style={styles.photoGrid}>
                      {selectedPhotos.map((photo, index) => (
                        <View key={index} style={styles.photoGridItem}>
                          <Animated.Image
                            source={{ uri: photo.uri }}
                            style={styles.photoGridImage}
                            entering={FadeInUp.duration(300)}
                          />
                          <TouchableOpacity
                            style={styles.photoRemoveButton}
                            onPress={() => removePhoto(index)}
                          >
                            <Ionicons name="close-circle" size={28} color="#FF6B6B" />
                          </TouchableOpacity>
                        </View>
                      ))}
                    </View>
                  )}

                  {selectedPhotos.length === 0 && (
                    <View style={styles.photoEmptyState}>
                      <Ionicons name="image-outline" size={48} color="rgba(152, 221, 228, 0.3)" />
                      <Text style={styles.photoEmptyText}>No photos selected</Text>
                      <Text style={styles.photoEmptySubtext}>Tap above to add up to 4 photos</Text>
                    </View>
                  )}

                </Animated.View>
              )}

            </View>
          </ScrollView>
        </KeyboardAvoidingView>


        <View style={[styles.footerContainer, { paddingBottom: Math.max(20, insets.bottom + 8) }]}>
          <TouchableOpacity
            style={[styles.footerButton, isSaveDisabled && styles.footerButtonDisabled]}
            onPress={createSource}
            disabled={isSaveDisabled}
            activeOpacity={0.85}
          >
            <Ionicons
              name={isSaveDisabled ? 'ellipse-outline' : 'add-circle-outline'}
              size={20}
              color={isSaveDisabled ? 'rgba(255, 255, 255, 0.65)' : '#000000'}
              style={styles.footerIcon}
            />
            <Text style={[styles.footerButtonText, isSaveDisabled && styles.footerButtonTextDisabled]}>
              {getButtonText()}
            </Text>
          </TouchableOpacity>
        </View>

        {Platform.OS === 'ios' && (
          <>
            <InputAccessoryView nativeID={TITLE_INPUT_ACCESSORY_ID}>
              <View style={styles.keyboardAccessory}>
                <TouchableOpacity style={styles.keyboardDoneButton} onPress={() => Keyboard.dismiss()}>
                  <Text style={styles.keyboardDoneText}>Done</Text>
                </TouchableOpacity>
              </View>
            </InputAccessoryView>
            <InputAccessoryView nativeID={CONTENT_INPUT_ACCESSORY_ID}>
              <View style={styles.keyboardAccessory}>
                <TouchableOpacity style={styles.keyboardDoneButton} onPress={() => Keyboard.dismiss()}>
                  <Text style={styles.keyboardDoneText}>Done</Text>
                </TouchableOpacity>
              </View>
            </InputAccessoryView>
          </>
        )}
        </View>
      </SafeAreaView>

      <AlmaAlert
        visible={showDuplicateAlert}
        title={sourceType === 'document' ? 'Duplicate Document' : 'Duplicate Recording'}
        message={duplicateInfo ? `This ${sourceType === 'document' ? 'document' : 'recording'} already exists:\n\n"${duplicateInfo.existingSources[0]?.title || 'Untitled'}"\n\nCreated ${duplicateInfo.existingSources[0]?.created_at ? new Date(duplicateInfo.existingSources[0].created_at).toLocaleDateString() : 'recently'}\n\nWhat would you like to do?` : `This ${sourceType === 'document' ? 'document' : 'recording'} already exists. What would you like to do?`}
        icon="alert-circle"
        iconColor="#808080"
        onDismiss={() => {
          setShowDuplicateAlert(false);
          setDuplicateInfo(null);
        }}
        actions={[
          {
            text: 'Keep Both',
            style: 'default',
            onPress: handleDuplicateKeepBoth,
          },
          {
            text: 'Cancel',
            style: 'cancel',
            onPress: handleDuplicateCancel,
          },
        ]}
      />

      <AlmaAlert
        visible={showUploadQueuedAlert}
        title="Upload Queued"
        message="Your file will be uploaded when you connect to WiFi."
        icon="cloud-upload"
        iconColor="#FF9500"
        onDismiss={() => setShowUploadQueuedAlert(false)}
        actions={[
          {
            text: 'OK',
            style: 'cancel',
            onPress: () => setShowUploadQueuedAlert(false),
          },
        ]}
      />

      {/* Group Management Sheet */}
      <GroupManagementSheet
        visible={groupManagementVisible}
        group={undefined}
        onClose={() => setGroupManagementVisible(false)}
        onSave={saveGroup}
      />

      {/* Onboarding guide for AddContent */}
      <AddContentGuideTooltip
        visible={showAddContentGuide}
        onDismiss={handleGuideClose}
      />
    </>
  );
};

export default AddContentScreen;

const styles = StyleSheet.create({
  modernModalSafeArea: {
    flex: 1,
    backgroundColor: '#000000',
  },
  modernModalOverlay: {
    flex: 1,
  },
  headerContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
    paddingVertical: 16,
    paddingTop: 24,
    position: 'relative',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    textAlign: 'center',
  },
  backButtonContainer: {
    position: 'absolute',
    left: 20,
  },
  keyboardAwareContent: {
    flex: 1,
  },
  modernModalContent: {
    flex: 1,
  },
  modernModalScrollContent: {
    paddingTop: 16,
    paddingBottom: 140,
  },
  typeSelectorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 12,
    paddingVertical: 20,
    paddingBottom: 40,
    gap: 12,
    justifyContent: 'center',
  },
  typeCard: {
    width: '31%',
    aspectRatio: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 16,
    padding: 12,
    alignItems: 'center',
    justifyContent: 'center',
    borderColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: 1,
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
    elevation: 0,
    position: 'relative',
  },
  typeCardActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.12)',
    borderColor: 'rgba(152, 221, 228, 0.75)',
    borderWidth: 2,
    shadowColor: '#55E7FF',
    shadowOffset: { width: 0, height: 16 },
    shadowOpacity: 0.45,
    shadowRadius: 26,
    elevation: 12,
  },
  typeCardIconWrapper: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  typeCardIconWrapperActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.25)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.6)',
  },
  typeCardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  typeCardTitleActive: {
    color: '#FFFFFF',
  },
  typeCardSubtitle: {
    fontSize: 12,
    color: '#8E8E93',
    textAlign: 'center',
  },
  typeCardSubtitleActive: {
    color: '#B7F6FF',
  },
  inputFormsContainer: {
    paddingHorizontal: 20,
  },
  modernInputSection: {
    marginBottom: 24,
  },
  modernInputHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 12,
  },
  modernInputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: '#98DDE4',
    letterSpacing: 1.2,
    flex: 1,
  },
  modernQuickActions: {
    flexDirection: 'row',
    gap: 8,
  },
  modernQuickActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: 'rgba(152, 221, 228, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
  },
  modernClearBtn: {
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderColor: 'rgba(255, 107, 107, 0.3)',
  },
  modernQuickActionText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#98DDE4',
  },
  modernClearText: {
    color: '#FF6B6B',
  },
  modernInputWrapper: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
    position: 'relative',
  },
  modernTextInput: {
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: '#FFFFFF',
    fontWeight: '400',
  },
  modernInputIcon: {
    position: 'absolute',
    left: 16,
    top: 14,
    zIndex: 1,
  },
  modernInputWithIcon: {
    paddingLeft: 44,
  },
  modernTextAreaWrapper: {
    minHeight: 160,
  },
  modernTextArea: {
    minHeight: 140,
    paddingTop: 14,
    lineHeight: 22,
  },
  modernInputFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    paddingLeft: 4,
  },
  modernCharCount: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.4)',
    fontWeight: '500',
  },
  modernCharCountWarning: {
    color: '#FF6B6B',
  },
  textLimitWarningBox: {
    backgroundColor: 'rgba(255, 149, 0, 0.12)',
    borderRadius: 10,
    padding: 10,
    marginTop: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 149, 0, 0.3)',
  },
  textLimitErrorBox: {
    backgroundColor: 'rgba(255, 107, 107, 0.12)',
    borderColor: 'rgba(255, 107, 107, 0.3)',
  },
  textLimitWarningText: {
    flex: 1,
    color: '#FF9500',
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
  textLimitErrorText: {
    color: '#FF6B6B',
  },
  modernYoutubeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.2)',
  },
  modernYoutubeIconWrapper: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modernYoutubeBadgeText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '500',
  },
  linkInfoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(152, 221, 228, 0.12)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  linkInfoIcon: {
    marginRight: 8,
    marginTop: 2,
  },
  linkInfoText: {
    flex: 1,
    color: 'rgba(255, 255, 255, 0.75)',
    fontSize: 12,
    lineHeight: 18,
  },
  modernFilePickerButton: {
    backgroundColor: 'rgba(255, 255, 255, 0.04)',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    borderStyle: 'dashed',
    overflow: 'hidden',
  },
  modernFilePickerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    gap: 14,
  },
  modernFileIconWrapper: {
    width: 56,
    height: 56,
    borderRadius: 12,
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modernFilePickerTextWrapper: {
    flex: 1,
  },
  modernFilePickerTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  modernFilePickerSubtitle: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.5)',
    fontWeight: '500',
  },
  modernFormatBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 16,
  },
  modernFormatBadge: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    backgroundColor: 'rgba(152, 221, 228, 0.12)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.25)',
  },
  modernFormatBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#98DDE4',
    letterSpacing: 0.5,
  },
  keyboardAccessory: {
    backgroundColor: 'rgba(18, 18, 20, 0.98)',
    borderTopWidth: 0,
    paddingHorizontal: 14,
    paddingTop: 6,
    paddingBottom: 32,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    marginBottom: Platform.select({ ios: -10, default: 0 }),
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
  keyboardDoneButton: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 12,
    backgroundColor: 'rgba(152, 221, 228, 0.2)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.35)',
    transform: [{ translateY: 6 }],
  },
  keyboardDoneText: {
    fontSize: 15,
    fontWeight: '600',
    color: '#ADF4FF',
  },
  successBanner: {
    position: 'absolute',
    left: 20,
    right: 20,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 18,
    borderRadius: 18,
    backgroundColor: 'rgba(169, 243, 255, 0.92)',
    borderWidth: 1,
    borderColor: 'rgba(173, 244, 255, 0.85)',
    gap: 12,
    zIndex: 20,
    shadowColor: '#55E7FF',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.25,
    shadowRadius: 18,
    elevation: 12,
  },
  successIconWrapper: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: 'rgba(0, 52, 60, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  successBannerText: {
    flex: 1,
    color: '#00272D',
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  footerContainer: {
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.08)',
    backgroundColor: 'rgba(12, 12, 14, 0.9)',
  },
  footerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 14,
    borderRadius: 14,
    backgroundColor: '#A9F3FF',
    shadowColor: '#55E7FF',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.3,
    shadowRadius: 24,
    elevation: 10,
  },
  footerButtonDisabled: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    shadowOpacity: 0,
  },
  footerButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#000000',
    letterSpacing: 0.2,
  },
  footerButtonTextDisabled: {
    color: 'rgba(255, 255, 255, 0.7)',
  },
  footerIcon: {
    marginLeft: -4,
  },
  fetchedContentPreview: {
    marginTop: 16,
    padding: 14,
    backgroundColor: 'rgba(152, 221, 228, 0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
  },
  fetchedContentText: {
    color: 'rgba(255, 255, 255, 0.8)',
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 8,
  },
  fetchErrorPreview: {
    marginTop: 16,
    padding: 14,
    backgroundColor: 'rgba(255, 107, 107, 0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 107, 107, 0.3)',
  },
  fetchErrorText: {
    color: 'rgba(255, 107, 107, 0.9)',
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 8,
  },
  fetchErrorHint: {
    color: 'rgba(255, 255, 255, 0.6)',
    fontSize: 12,
    lineHeight: 18,
    fontStyle: 'italic',
  },
  photoButtonsContainer: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 16,
  },
  photoActionButton: {
    flex: 1,
    backgroundColor: 'rgba(152, 221, 228, 0.12)',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(152, 221, 228, 0.3)',
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  photoActionButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#98DDE4',
  },
  photoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 16,
  },
  photoGridItem: {
    width: '30%',
    aspectRatio: 1,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    position: 'relative',
  },
  photoGridImage: {
    width: '100%',
    height: '100%',
    borderRadius: 12,
  },
  photoRemoveButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    borderRadius: 50,
  },
  photoEmptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    backgroundColor: 'rgba(152, 221, 228, 0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    marginBottom: 16,
  },
  photoEmptyText: {
    fontSize: 16,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.7)',
    marginTop: 16,
  },
  photoEmptySubtext: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.4)',
    marginTop: 8,
  },
  photoInfoBox: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: 'rgba(152, 221, 228, 0.12)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 0,
  },
});
