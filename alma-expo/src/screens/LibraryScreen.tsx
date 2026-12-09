import React, { useState, useEffect, useCallback, useRef, useTransition, useContext } from 'react';
import { View, Text, ScrollView, TouchableOpacity, TextInput, StyleSheet, Alert, RefreshControl, Dimensions, Platform } from 'react-native';
import Animated, { useSharedValue, useAnimatedStyle, withTiming, Easing, runOnJS } from 'react-native-reanimated';

const { width } = Dimensions.get('window');
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';
import { Source, Group, isApiError } from '../types';
import { v4 as uuidv4 } from 'uuid';
import { api } from '../services/api';
import { supabase } from '../config/supabase';
import { storageService } from '../services/storage';
import { localStorageService } from '../services/localStorage';
import { syncQueue } from '../services/syncQueue';
import { authService } from '../services/auth';
import { storageSettings } from '../services/storageSettings';
import { theme } from '../styles/theme';
import { ShortcutCard } from '../components/ShortcutCard';
import { ContinueLearningCard } from '../components/ContinueLearningCard';
import { RecentSourceItem } from '../components/RecentSourceItem';
import { FloatingActionButton } from '../components/FloatingActionButton';
import { GroupPillFilters } from '../components/GroupPillFilters';
import { AllGroupsSheet } from '../components/AllGroupsSheet';
import { GroupManagementSheet } from '../components/GroupManagementSheet';
import { GroupPicker } from '../components/GroupPicker';
import { SyncStatusIndicator } from '../components/SyncStatusIndicator';
import { AlmaSpinner } from '../components/AlmaSpinner';
import { dimensions, spacing, fontSize, responsive, moderateScale, timeAgo } from '../utils/responsive';
import { useBottomSpacingStyle } from '../utils/useBottomSpacing';
import { FocusGuideContext } from '../components/OnboardingGuideWrapper';
import { GlassCard } from '../components/ui/Premium';
import { LinearGradient } from 'expo-linear-gradient';
import { BlurView } from 'expo-blur';
import type { AddContentParams } from './AddContentScreen';

const FUNNY_SUBTEXTS = [
  "Turning your chaos into study materials since… right now.",
  "Relax. We did the hard part. You just learn stuff.",
  "Your professor talks fast. We don't.",
  "Alma: doing the work you definitely swore you'd do later.",
  "Study materials generated. Stress levels reduced.",
  "We listened to the lecture you mentally checked out of.",
  "Your notes are now smarter than you were at 8:30 a.m.",
  "Congrats. You're officially the organized friend.",
  "Coffee helps. We help more.",
  "Finally, notes that weren't written in a panic.",
  "We turned your lecture into flashcards. You're welcome.",
  "Because 'I'll review later' is the biggest lie.",
  "We transcribed everything. Even the professor's bad jokes.",
  "Your study materials have entered their glow-up era.",
  "You learn. We convert. Teamwork.",
  "Turning your academic suffering into academic success.",
  "We auto-made your notes. Feel free to take credit.",
];

export default function LibraryScreen({ navigation }: any) {
  const bottomSpacingStyle = useBottomSpacingStyle();
  const focusGuideContext = useContext(FocusGuideContext);
  const [sources, setSources] = useState<Source[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [isInitialLoading, setIsInitialLoading] = useState(true);
  const [searchInputValue, setSearchInputValue] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResultsVisible, setSearchResultsVisible] = useState(false);
  const [, startSearchTransition] = useTransition();
  const [randomSubtext] = useState(() => {
    return FUNNY_SUBTEXTS[Math.floor(Math.random() * FUNNY_SUBTEXTS.length)];
  });

  // Animation values
  const searchBoxOpacity = useSharedValue(0);
  const clearButtonOpacity = useSharedValue(0);
  const searchDebounceTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);
  
  const handleSearchChange = useCallback((text: string) => {
    setSearchInputValue(text);
  }, []);

  const handleClearSearch = useCallback(() => {
    if (searchDebounceTimeout.current) {
      clearTimeout(searchDebounceTimeout.current);
      searchDebounceTimeout.current = null;
    }
    setSearchInputValue('');
    startSearchTransition(() => setSearchQuery(''));
  }, [startSearchTransition]);

  useEffect(() => {
    if (searchDebounceTimeout.current) {
      clearTimeout(searchDebounceTimeout.current);
      searchDebounceTimeout.current = null;
    }

    const nextValue = searchInputValue.trim();

    if (!nextValue) {
      startSearchTransition(() => setSearchQuery(''));
      return;
    }

    searchDebounceTimeout.current = setTimeout(() => {
      startSearchTransition(() => setSearchQuery(nextValue));
      searchDebounceTimeout.current = null;
    }, 1000);

    return () => {
      if (searchDebounceTimeout.current) {
        clearTimeout(searchDebounceTimeout.current);
        searchDebounceTimeout.current = null;
      }
    };
  }, [searchInputValue, startSearchTransition]);

  // Group management state
  const [groups, setGroups] = useState<Partial<Group>[]>([]);
  const [selectedGroupFilter, setSelectedGroupFilter] = useState<string | null>(null); // null = "All"
  const [allGroupsSheetVisible, setAllGroupsSheetVisible] = useState(false);
  const [groupManagementVisible, setGroupManagementVisible] = useState(false);
  const [isLocalOnlyMode, setIsLocalOnlyMode] = useState(false);
  const [editingGroup, setEditingGroup] = useState<Partial<Group> | undefined>(undefined);
  const [groupPickerVisible, setGroupPickerVisible] = useState(false);
  const [movingSourceId, setMovingSourceId] = useState<string | undefined>(undefined);

  const openAddContent = useCallback(
    (params?: AddContentParams) => {
      navigation.navigate('AddContent', params);
    },
    [navigation]
  );

  useEffect(() => {
    loadSources();
    loadGroups();
    loadStorageMode();
    // Initialize sync queue with pending sources and groups
    syncQueue.initializeFromLocalStorage();
  }, []);

  // Check and show welcome guide on first load
  useEffect(() => {
    focusGuideContext?.checkAndShowWelcomeGuide?.();
  }, [focusGuideContext]);

  // Auto-refresh when library tab becomes active (e.g., after creating new audio)
  useFocusEffect(
    useCallback(() => {
      console.log('📚 [LIBRARY] Tab became active, refreshing sources and groups...');
      loadSources();
      loadGroups();
      loadStorageMode();
    }, [])
  );

  // Animate floating search box and clear button
  const trimmedSearchInput = searchInputValue.trim();
  const trimmedSearchQuery = searchQuery.trim();
  const isTyping = trimmedSearchInput.length > 0;
  const hasDebouncedQuery = trimmedSearchQuery.length > 0;

  useEffect(() => {
    clearButtonOpacity.value = withTiming(isTyping ? 1 : 0, {
      duration: isTyping ? 160 : 120,
      easing: isTyping ? Easing.out(Easing.quad) : Easing.in(Easing.quad),
    });
  }, [isTyping, clearButtonOpacity]);

  useEffect(() => {
    if (isTyping && !searchResultsVisible) {
      setSearchResultsVisible(true);
    }

    searchBoxOpacity.value = withTiming(isTyping ? 1 : 0, {
      duration: isTyping ? 180 : 120,
      easing: isTyping ? Easing.out(Easing.quad) : Easing.in(Easing.quad),
    }, (finished) => {
      if (finished && !isTyping) {
        runOnJS(setSearchResultsVisible)(false);
      }
    });
  }, [isTyping, searchResultsVisible, searchBoxOpacity]);

  // Animated styles
  const clearButtonAnimatedStyle = useAnimatedStyle(() => ({
    opacity: clearButtonOpacity.value,
  }));

  const searchResultsAnimatedStyle = useAnimatedStyle(() => ({
    opacity: searchBoxOpacity.value,
  }));

  const loadSources = async (forceCloudRefresh = false) => {
    const userId = authService.getCurrentUserId() || '';

    try {
      // 1. ALWAYS load and display local sources first for instant UI response
      console.log('📱 [LIBRARY] Loading local sources for immediate display...');
      const localSources = await localStorageService.listAllSources();

      // Filter out sources with missing required fields to prevent crashes
      const validSources = localSources.filter(s => 
        s.id && s.title && s.user_id && s.type
      );

      if (validSources.length > 0) {
        // Sort local sources by last_opened_at to match eventual cloud ordering
        const sortedLocalSources = [...validSources].sort((a, b) => {
          const aTime = new Date(a.last_opened_at || a.created_at || 0).getTime();
          const bTime = new Date(b.last_opened_at || b.created_at || 0).getTime();
          return bTime - aTime;
        });

        console.log(`📚 [LIBRARY] Displaying ${sortedLocalSources.length} valid local sources (filtered from ${localSources.length})`);
        setSources(sortedLocalSources as Source[]);
      }

      // Always hide loading overlay after checking local sources
      setIsInitialLoading(false);

      // 2. Start background cloud sync (don't block UI)
      // Use a small delay to let the UI render first
      setTimeout(() => {
        syncWithCloud(localSources, forceCloudRefresh);
      }, 100);

    } catch (error) {
      console.error('❌ [LIBRARY] Failed to load local sources:', error);
      // Even if local loading fails, try cloud as last resort
      setIsInitialLoading(false);
      syncWithCloud([], forceCloudRefresh);
    }
  };

  const syncWithCloud = async (localSources: Partial<Source>[], forceRefresh = false) => {
    const userId = authService.getCurrentUserId();

    // Skip sync if user is not authenticated
    if (!userId) {
      console.log('🔒 [LIBRARY] User not authenticated, skipping cloud sync');
      return;
    }

    try {
      console.log('☁️ [LIBRARY] Starting background cloud sync...');

      // Check if we're offline (simple check)
      const isOnline = await checkNetworkConnectivity();
      if (!isOnline && !forceRefresh) {
        console.log('📴 [LIBRARY] Device appears offline, skipping cloud sync');
        return;
      }

      // Load synced sources from database
      const { data: remoteSources, error } = await supabase
        .from('sources')
        .select('*')
        .eq('user_id', userId)
        .eq('is_ephemeral', false)
        .order('last_opened_at', { ascending: false });

      if (error) {
        throw error;
      }

      console.log(`☁️ [LIBRARY] Retrieved ${remoteSources?.length || 0} sources from cloud`);

      // Merge and deduplicate sources properly
      const mergedSources = await mergeLocalAndRemoteSources(localSources, remoteSources || []);
      
      // Only update UI if the merged sources are meaningfully different
      // This prevents unnecessary re-renders
      if (shouldUpdateSourcesList(mergedSources)) {
        console.log(`📚 [LIBRARY] Updating UI with ${mergedSources.length} merged sources`);
        setSources(mergedSources);
      }
      
      // Background cleanup and caching
      await performBackgroundMaintenance(localSources, remoteSources || []);
      
    } catch (error) {
      console.error('❌ [LIBRARY] Cloud sync failed:', error);
      // Don't show error to user for background sync failures
      // Local sources are already displayed
    }
  };

  const checkNetworkConnectivity = async (): Promise<boolean> => {
    try {
      // Simple connectivity check - try to reach Supabase
      const { error } = await supabase.from('sources').select('id').limit(1);
      return !error;
    } catch {
      return false;
    }
  };

  const mergeLocalAndRemoteSources = async (
    localSources: Partial<Source>[], 
    remoteSources: Source[]
  ): Promise<Source[]> => {
    const mergedSources: Source[] = [];
    const processedIds = new Set<string>();
    const localSourceMap = new Map(localSources.map(s => [s.id!, s]));
    
    // Add remote sources first (they are the "source of truth" for synced data)
    for (const remoteSource of remoteSources) {
      const existingLocal = localSourceMap.get(remoteSource.id);
      mergedSources.push({
        ...remoteSource,
        // Preserve local-only fields that aren't in the database
        local_audio_path: existingLocal?.local_audio_path,
        local_transcript_path: existingLocal?.local_transcript_path,
        local_path: existingLocal?.local_path,
        content_id: remoteSource.content_id || existingLocal?.content_id,
        audio_content_id: remoteSource.audio_content_id || existingLocal?.audio_content_id,
        compressed_content_id: remoteSource.compressed_content_id || existingLocal?.compressed_content_id,
        // Preserve document metadata (local-only, not synced to cloud)
        document_content_id: existingLocal?.document_content_id,
        document_mime_type: existingLocal?.document_mime_type,
        sync_status: 'synced' as const,
      });
      processedIds.add(remoteSource.id);
    }

    // Add local sources that aren't in remote (pending/failed uploads)
    for (const localSource of localSources) {
      if (localSource.id && !processedIds.has(localSource.id)) {
        mergedSources.push(localSource as Source);
        processedIds.add(localSource.id);
      }
    }
    
    // Sort by creation date (newest first) then by last_opened_at
    mergedSources.sort((a, b) => {
      const aTime = new Date(a.last_opened_at || a.created_at || 0).getTime();
      const bTime = new Date(b.last_opened_at || b.created_at || 0).getTime();
      return bTime - aTime;
    });

    return mergedSources;
  };

  const shouldUpdateSourcesList = (newSources: Source[]): boolean => {
    // Simple check: if count changed or if we don't have sources yet
    if (sources.length !== newSources.length || sources.length === 0) {
      return true;
    }

    // Check if any source IDs are different (quick comparison)
    const currentIds = new Set(sources.map(s => s.id));
    const newIds = new Set(newSources.map(s => s.id));

    if (currentIds.size !== newIds.size) {
      return true;
    }

    for (const id of newIds) {
      if (!currentIds.has(id)) {
        return true;
      }
    }

    // Check if the order changed (compare first 10 items to avoid reordering on minor timestamp changes)
    const checkCount = Math.min(10, sources.length);
    for (let i = 0; i < checkCount; i++) {
      if (sources[i]?.id !== newSources[i]?.id) {
        // Order changed in the top items
        return true;
      }
    }

    return false;
  };

  const performBackgroundMaintenance = async (
    localSources: Partial<Source>[], 
    remoteSources: Source[]
  ): Promise<void> => {
    try {
      const localSourceMap = new Map(localSources.map(s => [s.id!, s]));
      
      // Clean up local sources that were deleted from cloud
      if (remoteSources.length > 0) {
        const remoteIds = new Set(remoteSources.map(s => s.id));
        for (const localSource of localSources) {
          if (localSource.id && localSource.sync_status === 'synced' && !remoteIds.has(localSource.id)) {
            console.log(`🗑️ [LIBRARY] Cleaning up deleted source: ${localSource.id}`);
            await localStorageService.deleteLocalSource(localSource.id);
          }
        }
      }
      
      // Cache updated remote sources locally for offline access
      for (const remoteSource of remoteSources) {
        const existingLocal = localSourceMap.get(remoteSource.id);
        
        // Only update cache if data has changed
        if (!existingLocal || 
            existingLocal.sync_status !== 'synced' ||
            new Date(existingLocal.last_sync_attempt || 0) < new Date(remoteSource.last_opened_at || 0)) {
          const mergedMetadata = {
            ...existingLocal,
            ...remoteSource,
            content_id: remoteSource.content_id || existingLocal?.content_id,
            audio_content_id: remoteSource.audio_content_id || existingLocal?.audio_content_id,
            compressed_content_id: remoteSource.compressed_content_id || existingLocal?.compressed_content_id,
            sync_status: 'synced' as const,
            last_sync_attempt: new Date().toISOString(),
          };

          await localStorageService.saveSourceMetadata(mergedMetadata);
        }
      }
      
      console.log('🔄 [LIBRARY] Background maintenance completed');
    } catch (error) {
      console.warn('⚠️ [LIBRARY] Background maintenance failed:', error);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await loadSources(true); // Force cloud refresh on manual pull-to-refresh
    setRefreshing(false);
  };

  const openSource = async (source: Source) => {
    const now = new Date().toISOString();

    await supabase
      .from('sources')
      .update({ last_opened_at: now })
      .eq('id', source.id);

    try {
      await localStorageService.updateLocalSource(source.id, {
        ...source,
        last_opened_at: now,
      });
    } catch (error) {
      console.warn('⚠️ [LIBRARY] Failed to update local last_opened_at:', error);
    }

    navigation.navigate('Focus', { source });
  };

  const deleteSource = async (id: string) => {
    try {
      setSources(prev => prev.filter(source => source.id !== id));

      await localStorageService.deleteLocalSource(id);

      const source = sources.find(s => s.id === id);
      console.log(`Deleting source ${id}, sync_status: ${source?.sync_status}`);
      console.log(`Source content IDs:`, {
        content_id: source?.content_id,
        audio_content_id: source?.audio_content_id,
        document_content_id: source?.document_content_id,
        photo_content_ids: source?.photo_content_ids,
      });

      if (source) {
        supabase.from('sources').delete().eq('id', id)
          .then(result => {
            console.log('Database deletion result:', result);

            if (result.error) {
              console.error('Failed to delete source:', result.error);
            } else {
              console.log('Successfully deleted source from database');
            }
          })
          .catch(error => {
            console.error('Failed to delete from database:', error);
          });

        if (source.content_id) {
          console.log(`Deleting text content by ID: ${source.content_id}`);
          storageService.deleteByContentId(source.content_id).catch(error => {
            console.error('Failed to delete text content:', error);
          });
        }

        if (source.audio_content_id) {
          console.log(`Deleting audio content by ID: ${source.audio_content_id}`);
          storageService.deleteByContentId(source.audio_content_id).catch(error => {
            console.error('Failed to delete audio content:', error);
          });
        }

        if (source.document_content_id) {
          console.log(`Deleting document content by ID: ${source.document_content_id}`);
          storageService.deleteByContentId(source.document_content_id).catch(error => {
            console.error('Failed to delete document content:', error);
          });
        }

        if (source.photo_content_ids && Array.isArray(source.photo_content_ids)) {
          console.log(`Deleting ${source.photo_content_ids.length} photo(s)`);
          for (const photoContentId of source.photo_content_ids) {
            storageService.deleteByContentId(photoContentId).catch(error => {
              console.error('Failed to delete photo content:', error);
            });
          }
        }
      }
    } catch (error) {
      console.error('Failed to delete source:', error);
      await loadSources();
      Alert.alert('Error', 'Unable to delete. Please try again.');
    }
  };

  const retrySync = async (sourceId: string) => {
    try {
      await syncQueue.retrySource(sourceId);
      await loadSources();

      Alert.alert(
        'Retry Started',
        'Sync retry has been initiated. The source will sync in the background.',
        [{ text: 'OK' }]
      );
    } catch (error) {
      console.error('Failed to retry sync:', error);
      Alert.alert('Error', 'Sync failed. Please try again.');
    }
  };

  const loadStorageMode = async () => {
    try {
      const config = await storageSettings.loadSettings();
      setIsLocalOnlyMode(config.mode === 'local');
    } catch (error) {
      console.error('Failed to load storage mode:', error);
    }
  };

  // Group management functions
  const loadGroups = async () => {
    try {
      // Load local groups first
      const localGroups = await localStorageService.listAllGroups();
      setGroups(localGroups);

      // Default to "All" view (selectedGroupFilter = null)
      // No need to manage expanded states anymore

      // Sync with cloud in background
      try {
        const userId = authService.getCurrentUserId();
        if (userId) {
          const { data: remoteGroups, error } = await supabase
            .from('groups')
            .select('*')
            .eq('user_id', userId)
            .order('order_index', { ascending: true});

          if (!error && remoteGroups) {
            // Reload local groups to ensure we have the latest (including newly created ones)
            const freshLocalGroups = await localStorageService.listAllGroups();

            // Merge local pending groups with remote synced groups
            const localPendingGroups = freshLocalGroups.filter(g => g.sync_status === 'pending');
            const remoteGroupIds = new Set(remoteGroups.map(g => g.id));

            // Keep local pending groups that aren't in remote yet
            const pendingNotInRemote = localPendingGroups.filter(g => !remoteGroupIds.has(g.id));

            // Combine remote groups with local pending groups
            const mergedGroups = [...remoteGroups, ...pendingNotInRemote];
            setGroups(mergedGroups);

            // Cache remote groups locally
            for (const group of remoteGroups) {
              await localStorageService.saveGroupMetadata({
                ...group,
                sync_status: 'synced' as const,
              });
            }
          }
        }
      } catch (error) {
        console.warn('Failed to sync groups from cloud:', error);
      }
    } catch (error) {
      console.error('Failed to load groups:', error);
    }
  };

  const saveGroup = async (groupData: Partial<Group>) => {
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
      } else {
        setGroups(prev => prev.map(g => g.id === groupId ? group : g));
      }

      // Sync to cloud
      await syncQueue.addGroupToQueue(group, 10);

      Alert.alert('Success', isNew ? 'Group created' : 'Group updated');
    } catch (error) {
      console.error('Failed to save group:', error);
      Alert.alert('Error', 'Failed to save group. Please try again.');
    }
  };

  const deleteGroup = async (groupId: string) => {
    try {
      // Move all sources in this group to ungrouped
      const groupSources = sources.filter(s => s.group_id === groupId);
      for (const source of groupSources) {
        await localStorageService.updateLocalSource(source.id, { ...source, group_id: undefined });

        // Update cloud
        await supabase
          .from('sources')
          .update({ group_id: null })
          .eq('id', source.id);
      }

      // Delete group locally
      await localStorageService.deleteLocalGroup(groupId);

      // Delete from cloud
      await supabase.from('groups').delete().eq('id', groupId);

      // Update UI
      setGroups(prev => prev.filter(g => g.id !== groupId));
      setSources(prev => prev.map(s => s.group_id === groupId ? { ...s, group_id: undefined } : s));

      Alert.alert('Success', 'Group deleted. Sources moved to ungrouped.');
    } catch (error) {
      console.error('Failed to delete group:', error);
      Alert.alert('Error', 'Failed to delete group. Please try again.');
    }
  };

  const moveSourceToGroup = async (sourceId: string, groupId: string | null) => {
    try {
      const source = sources.find(s => s.id === sourceId);
      if (!source) return;

      // Update locally
      await localStorageService.updateLocalSource(sourceId, {
        ...source,
        group_id: groupId || undefined,
      });

      // Update cloud
      await supabase
        .from('sources')
        .update({ group_id: groupId })
        .eq('id', sourceId);

      // Update UI
      setSources(prev => prev.map(s => s.id === sourceId ? { ...s, group_id: groupId || undefined } : s));

      Alert.alert('Success', 'Source moved to ' + (groupId ? 'group' : 'ungrouped'));
    } catch (error) {
      console.error('Failed to move source:', error);
      Alert.alert('Error', 'Failed to move source. Please try again.');
    }
  };

  const openGroupManagement = (group?: Partial<Group>) => {
    setEditingGroup(group);
    setGroupManagementVisible(true);
  };

  const openGroupPicker = (sourceId: string) => {
    setMovingSourceId(sourceId);
    setGroupPickerVisible(true);
  };

  const filteredByGroup = React.useMemo(() => {
    return sources.filter(source => {
      if (selectedGroupFilter === null) {
        return true;
      }
      if (selectedGroupFilter === '__ungrouped__') {
        return !source.group_id;
      }
      return source.group_id === selectedGroupFilter;
    });
  }, [sources, selectedGroupFilter]);

  const searchResults = React.useMemo(() => {
    if (!hasDebouncedQuery) {
      return [];
    }

    const normalizedQuery = trimmedSearchQuery.toLowerCase();
    return filteredByGroup.filter(source =>
      (source.title || '').toLowerCase().includes(normalizedQuery)
    );
  }, [filteredByGroup, hasDebouncedQuery, trimmedSearchQuery]);

  // Main list always reflects group filter ordering
  const displaySources = filteredByGroup;

  const getGreeting = () => {
    const user = authService.getCurrentUser();
    const hour = new Date().getHours();
    let greeting = 'Hello';

    if (hour < 12) greeting = 'Good morning';
    else if (hour < 18) greeting = 'Good afternoon';
    else greeting = 'Good evening';

    // Get first name from user metadata or email
    let displayName: string | null = null;

    // Try to get from user metadata first (display_name is saved by auth service)
    if (user?.user_metadata?.display_name) {
      displayName = user.user_metadata.display_name.split(' ')[0];
      // Save locally for fast display
      try {
        const AsyncStorage = require('@react-native-async-storage/async-storage').default;
        AsyncStorage.setItem('alma_display_name', displayName);
      } catch (e) {
        // Silent fail on local save
      }
    } else if (user?.user_metadata?.first_name) {
      displayName = user.user_metadata.first_name;
    } else if (user?.user_metadata?.name) {
      displayName = user.user_metadata.name.split(' ')[0];
    } else if (user?.email) {
      // Fallback: extract from email
      const emailPart = user.email.split('@')[0];
      // Handle formats like "john.doe" or "johndoe"
      const namePart = emailPart.includes('.') ? emailPart.split('.')[0] : emailPart;
      displayName = namePart.charAt(0).toUpperCase() + namePart.slice(1).toLowerCase();
    }

    return displayName ? `${greeting}, ${displayName}` : greeting;
  };

  const handleShortcut = (action: string) => {
    switch (action) {
      case 'add':
        openAddContent();
        break;
      case 'paste':
        openAddContent({ autoPaste: true });
        break;
      case 'capture':
        // Navigate to Capture tab
        navigation.navigate('Capture');
        break;
      case 'settings':
        // Navigate to Settings - assuming we have a settings screen
        navigation.navigate('Settings');
        break;
    }
  };

  const handleQuickAction = (action: string) => {
    switch (action) {
      case 'add':
        openAddContent();
        break;
      case 'paste':
        openAddContent({ autoPaste: true, initialSourceType: 'text' });
        break;
      case 'record':
        // Navigate to Capture tab and auto-start recording
        navigation.navigate('Capture', { autoStart: true });
        break;
      case 'upload':
        openAddContent({ initialSourceType: 'document', autoPaste: true });
        break;
    }
  };


  return (
    <SafeAreaView style={styles.container}>
      {isInitialLoading && (
        <View style={styles.loadingOverlay}>
          <AlmaSpinner size={60} color="#98DDE4" />
          <Text style={styles.loadingText}>Loading your library...</Text>
        </View>
      )}
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={bottomSpacingStyle}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor="#98DDE4"
          />
        }
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerTop}>
            <View style={styles.greetingContainer}>
              <Text style={styles.greeting}>{getGreeting()}</Text>
              <Text style={styles.greetingSubtext}>Ready to learn something new?</Text>
            </View>
          </View>

          {/* Search Bar */}
          <View style={styles.searchWrapper}>
            <BlurView intensity={20} tint="dark" style={styles.searchBlur}>
              <View style={styles.searchContainer}>
                <Ionicons name="search" size={20} color="#8E8E93" style={styles.searchIcon} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Search"
                  placeholderTextColor="#8E8E93"
                  value={searchInputValue}
                  onChangeText={handleSearchChange}
                />
                <Animated.View
                  style={clearButtonAnimatedStyle}
                  pointerEvents={isTyping ? 'auto' : 'none'}
                >
                  <TouchableOpacity
                    onPress={handleClearSearch}
                    style={styles.clearButton}
                    hitSlop={{ top: 8, right: 8, bottom: 8, left: 8 }}
                    activeOpacity={0.7}
                  >
                    <Ionicons name="close-circle" size={20} color="#8E8E93" />
                  </TouchableOpacity>
                </Animated.View>
              </View>
            </BlurView>
          </View>
        </View>

        {/* Quick Actions */}
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, styles.sectionTitleWithMargin]}>Quick actions</Text>
          <View style={styles.quickActionsGrid}>
            {/* Add Source */}
            <TouchableOpacity
              onPress={() => handleQuickAction('add')}
              activeOpacity={0.7}
              style={styles.quickActionCardWrapper}
            >
              <View style={styles.quickActionCard}>
                <LinearGradient
                  colors={['#4A90E2', '#7DC2C7', '#8B7EC8']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  locations={[0, 0.5, 1]}
                  style={styles.quickActionIconWrapper}
                >
                  <Ionicons name="add" size={20} color="#FFFFFF" />
                </LinearGradient>
                <Text style={styles.quickActionTitle}>Add Source</Text>
              </View>
            </TouchableOpacity>

            {/* Paste Text */}
            <TouchableOpacity
              onPress={() => handleQuickAction('paste')}
              activeOpacity={0.7}
              style={styles.quickActionCardWrapper}
            >
              <View style={styles.quickActionCard}>
                <LinearGradient
                  colors={['#6B73E8', '#4A90E2', '#7DC2C7']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  locations={[0, 0.4, 1]}
                  style={styles.quickActionIconWrapper}
                >
                  <Ionicons name="clipboard-outline" size={20} color="#FFFFFF" />
                </LinearGradient>
                <Text style={styles.quickActionTitle}>Paste Text</Text>
              </View>
            </TouchableOpacity>

            {/* Upload File */}
            <TouchableOpacity
              onPress={() => handleQuickAction('upload')}
              activeOpacity={0.7}
              style={styles.quickActionCardWrapper}
            >
              <View style={styles.quickActionCard}>
                <LinearGradient
                  colors={['#5B9BD5', '#7DC2C7', '#7B68C5']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  locations={[0, 0.55, 1]}
                  style={styles.quickActionIconWrapper}
                >
                  <Ionicons name="cloud-upload-outline" size={20} color="#FFFFFF" />
                </LinearGradient>
                <Text style={styles.quickActionTitle}>Upload File</Text>
              </View>
            </TouchableOpacity>

            {/* Record */}
            <TouchableOpacity
              onPress={() => handleQuickAction('record')}
              activeOpacity={0.7}
              style={styles.quickActionCardWrapper}
            >
              <View style={styles.quickActionCard}>
                <LinearGradient
                  colors={['#8B7EC8', '#5B9BD5', '#4ECDC4']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  locations={[0, 0.6, 1]}
                  style={styles.quickActionIconWrapper}
                >
                  <Ionicons name="mic" size={20} color="#FFFFFF" />
                </LinearGradient>
                <Text style={styles.quickActionTitle}>Record</Text>
              </View>
            </TouchableOpacity>
          </View>
        </View>

        {/* Continue Learning */}
        {sources.length > 0 && (
          <View style={styles.section}>
            <Text style={[styles.sectionTitle, styles.sectionTitleWithMargin]}>Continue learning</Text>
            <ScrollView
              horizontal
              pagingEnabled
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.continueScrollContent}
              snapToInterval={width - 32}
              decelerationRate="fast"
            >
              {sources.slice(0, 3).map((source) => {
                const group = groups.find(g => g.id === source.group_id);
                return (
                  <ContinueLearningCard
                    key={source.id}
                    source={source}
                    group={group}
                    onPress={() => openSource(source)}
                  />
                );
              })}
            </ScrollView>
          </View>
        )}


        {/* Library Section with Pill Filters */}
        {sources.length > 0 && (
          <View style={styles.section}>
            {/* Recents Title */}
            <Text style={[styles.sectionTitle, styles.sectionTitleWithMargin]}>Recents</Text>

            {/* Pill Filters Header with Manage Button */}
            <View style={styles.pillFiltersContainer}>
              <View style={{ flex: 1 }}>
                <GroupPillFilters
                  groups={groups}
                  selectedGroupId={selectedGroupFilter}
                  onSelectGroup={setSelectedGroupFilter}
                  maxVisiblePills={3}
                />
              </View>
              <TouchableOpacity
                onPress={() => setAllGroupsSheetVisible(true)}
                style={styles.manageGroupsButton}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
              >
                <Ionicons name="folder-outline" size={20} color="#98DDE4" />
              </TouchableOpacity>
            </View>

            {/* Recent Sources List */}
            {displaySources.length > 0 ? (
              <View style={styles.recentsContainer}>
                {/* Display all sources in recency order (last_opened_at) regardless of group status */}
                {displaySources.map((source) => {
                  const group = groups.find(g => g.id === source.group_id);
                  return (
                    <RecentSourceItem
                      key={source.id}
                      source={source}
                      group={group}
                      isLocalOnlyMode={isLocalOnlyMode}
                      onPress={() => openSource(source)}
                      onDelete={() => deleteSource(source.id)}
                      onRetrySync={() => retrySync(source.id)}
                      onLongPress={() => openGroupPicker(source.id)}
                    />
                  );
                })}
              </View>
            ) : (
              <View style={styles.noResultsContainer}>
                <Ionicons name="search-outline" size={32} color="#8E8E93" />
                <Text style={styles.noResultsText}>No sources found</Text>
                {selectedGroupFilter !== null && (
                  <Text style={styles.noResultsSubtext}>Try selecting a different group</Text>
                )}
              </View>
            )}
          </View>
        )}

        {/* Empty State */}
        {sources.length === 0 && !hasDebouncedQuery && (
          <View style={styles.emptyState}>
            <LinearGradient
              colors={['rgba(152, 221, 228, 0.1)', 'rgba(0, 153, 255, 0.1)']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.emptyIconContainer}
            >
              <View style={styles.emptyIconGlow} />
              <Ionicons name="sparkles" size={36} color="#98DDE4" />
            </LinearGradient>
            
            <Text style={styles.emptyTitle}>Start Your Journey</Text>
            <Text style={styles.emptySubtitle}>
              Transform knowledge into understanding{'\n'}with AI-powered learning
            </Text>
            
            <TouchableOpacity
              style={styles.emptyButtonContainer}
              onPress={() => openAddContent()}
              activeOpacity={0.8}
            >
              <BlurView intensity={30} tint="dark" style={styles.emptyButtonBlur}>
                <LinearGradient
                  colors={['rgba(152, 221, 228, 0.9)', 'rgba(0, 153, 255, 0.9)']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.emptyButton}
                >
                  <Ionicons name="add-circle" size={20} color="#FFFFFF" />
                  <Text style={styles.emptyButtonText}>Add Your First Source</Text>
                </LinearGradient>
              </BlurView>
            </TouchableOpacity>
            
            <View style={styles.emptyHints}>
              <View style={styles.emptyHintRow}>
                <Ionicons name="document-text-outline" size={16} color="rgba(255, 255, 255, 0.4)" />
                <Text style={styles.emptyHintText}>Paste articles & documents</Text>
              </View>
              <View style={styles.emptyHintRow}>
                <Ionicons name="mic-outline" size={16} color="rgba(255, 255, 255, 0.4)" />
                <Text style={styles.emptyHintText}>Record or upload audio</Text>
              </View>
              <View style={styles.emptyHintRow}>
                <Ionicons name="link-outline" size={16} color="rgba(255, 255, 255, 0.4)" />
                <Text style={styles.emptyHintText}>Import from web URLs</Text>
              </View>
            </View>
          </View>
        )}

      </ScrollView>

      {/* Transparent Backdrop - tap to dismiss search */}
      {searchResultsVisible && (
        <TouchableOpacity
          activeOpacity={1}
          onPress={handleClearSearch}
          style={styles.searchBackdrop}
        />
      )}

      {/* Floating Search Results Box */}
      {searchResultsVisible && (
        <Animated.View
          style={[
            styles.searchResultsFloating,
            searchResultsAnimatedStyle,
          ]}
          pointerEvents={isTyping ? 'auto' : 'none'}
        >
          <View style={styles.searchResultsWrapper}>
            <BlurView intensity={20} tint="dark" style={styles.searchResultsBlur}>
              <View style={styles.searchResultsContainer}>
                {!hasDebouncedQuery ? null : searchResults.length === 0 ? (
                  <BlurView intensity={30} tint="dark" style={styles.searchResultsEmptyBlur}>
                    <View style={styles.searchResultsEmpty}>
                      <Ionicons name="search-outline" size={32} color="#8E8E93" />
                      <Text style={styles.searchResultsEmptyTitle}>No results found</Text>
                      <Text style={styles.searchResultsEmptySubtitle}>
                        No sources match "{trimmedSearchQuery}"
                      </Text>
                    </View>
                  </BlurView>
                ) : (
                  <ScrollView
                    style={styles.searchResultsScroll}
                    showsVerticalScrollIndicator={true}
                  >
                    {searchResults.map((source) => {
                      const group = groups.find(g => g.id === source.group_id);
                      return (
                        <RecentSourceItem
                          key={source.id}
                          source={source}
                          group={group}
                          isLocalOnlyMode={isLocalOnlyMode}
                          onPress={() => openSource(source)}
                          onDelete={() => deleteSource(source.id)}
                          onRetrySync={() => retrySync(source.id)}
                          onLongPress={() => openGroupPicker(source.id)}
                        />
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            </BlurView>
          </View>
        </Animated.View>
      )}

      <FloatingActionButton onPress={() => openAddContent()} />

      {/* All Groups Sheet */}
      <AllGroupsSheet
        visible={allGroupsSheetVisible}
        groups={groups}
        selectedGroupId={selectedGroupFilter}
        onClose={() => setAllGroupsSheetVisible(false)}
        onSelect={(groupId) => {
          setSelectedGroupFilter(groupId);
          setAllGroupsSheetVisible(false);
        }}
        onEditGroup={(group) => {
          setAllGroupsSheetVisible(false);
          openGroupManagement(group);
        }}
        onDeleteGroup={(groupId) => {
          Alert.alert(
            'Delete Group',
            `Are you sure you want to delete this group? Sources will be moved to Ungrouped.`,
            [
              { text: 'Cancel', style: 'cancel' },
              { text: 'Delete', style: 'destructive', onPress: () => deleteGroup(groupId) },
            ]
          );
        }}
      />

      {/* Group Management Sheet */}
      <GroupManagementSheet
        visible={groupManagementVisible}
        group={editingGroup}
        onClose={() => {
          setGroupManagementVisible(false);
          setEditingGroup(undefined);
        }}
        onSave={saveGroup}
      />

      {/* Group Picker for Moving Sources */}
      <GroupPicker
        visible={groupPickerVisible}
        groups={groups}
        currentGroupId={sources.find(s => s.id === movingSourceId)?.group_id}
        onClose={() => {
          setGroupPickerVisible(false);
          setMovingSourceId(undefined);
        }}
        onSelect={(groupId) => {
          if (movingSourceId) {
            moveSourceToGroup(movingSourceId, groupId);
          }
        }}
      />

    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  loadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: '#000000',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 1000,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#999',
  },
  scrollView: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 24,
  },
  headerTop: {
    marginBottom: 20,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  greetingContainer: {
    flex: 1,
  },
  greeting: {
    fontSize: 24,
    fontWeight: '400',
    color: '#FFFFFF',
    marginBottom: 4,
    fontFamily: Platform.select({
      ios: 'Georgia',
      android: 'serif',
      default: 'Georgia',
    }),
  },
  greetingSubtext: {
    fontSize: 14,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.5)',
    fontFamily: Platform.select({
      ios: 'System',
      android: 'sans-serif',
      default: 'System',
    }),
  },
  headerIconContainer: {
    marginLeft: 16,
  },
  headerIconGradient: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
  },
  titleContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  logoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  logo: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#98DDE4',
    marginRight: 8,
  },
  appName: {
    fontSize: 28,
    fontWeight: '400',
    color: '#FFFFFF',
    fontFamily: Platform.select({
      ios: 'Georgia',
      android: 'serif',
      default: 'Georgia',
    }),
  },
  streak: {
    fontSize: 14,
    color: '#8E8E93',
  },
  searchWrapper: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.3)',
    marginTop: 2,
    marginBottom: 4,
  },
  searchBlur: {
    borderRadius: 999,
    overflow: 'hidden',
  },
  searchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(28, 28, 30, 0.8)',
    borderRadius: 999,
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  searchIcon: {
    marginRight: 6,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    color: '#FFFFFF',
  },
  clearButton: {
    marginLeft: 6,
    padding: 2,
  },
  searchBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'transparent',
    zIndex: 99,
  },
  searchResultsFloating: {
    position: 'absolute',
    top: 170,
    left: 0,
    right: 0,
    zIndex: 100,
    paddingHorizontal: 16,
  },
  searchResultsWrapper: {
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 8,
    },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 10,
  },
  searchResultsBlur: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  searchResultsContainer: {
    backgroundColor: 'rgba(28, 28, 30, 0.8)',
    borderRadius: 16,
    maxHeight: 400,
  },
  searchResultsScroll: {
    maxHeight: 400,
  },
  searchResultsEmptyBlur: {
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    overflow: 'hidden',
    marginHorizontal: 16,
    marginVertical: 16,
  },
  searchResultsEmpty: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  searchResultsEmptyTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#FFFFFF',
    marginTop: 16,
    marginBottom: 8,
  },
  searchResultsEmptySubtitle: {
    fontSize: 14,
    color: '#8E8E93',
    textAlign: 'center',
  },
  section: {
    marginBottom: 32,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginHorizontal: 16,
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '400',
    color: '#FFFFFF',
    marginBottom: 20,
    fontFamily: Platform.select({
      ios: 'Georgia',
      android: 'serif',
      default: 'Georgia',
    }),
  },
  sectionTitleWithMargin: {
    marginHorizontal: 16,
  },
  manageGroupsButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: 'rgba(152, 221, 228, 0.08)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.15)',
  },
  manageGroupsText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#98DDE4',
    letterSpacing: 0.3,
  },
  shortcuts: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 10,
    justifyContent: 'space-between',
  },
  quickActionsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    gap: 10,
    marginBottom: 8,
    justifyContent: 'space-between',
  },
  quickActionCardWrapper: {
    width: (width - 32 - 10) / 2,
    borderRadius: 30,
    overflow: 'hidden',
  },
  quickActionCard: {
    // Match GroupPillFilters pill background
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 30,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderWidth: 1,
    // Match GroupPillFilters pill border
    borderColor: 'rgba(255, 255, 255, 0.1)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    minHeight: 56,
    gap: 10,
  },
  quickActionBlur: {
    borderRadius: 16,
    overflow: 'hidden',
  },
  quickActionGloss: {
    backgroundColor: 'rgba(20, 20, 20, 0.35)',
    borderRadius: 16,
    paddingVertical: 10,
    paddingHorizontal: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-start',
    minHeight: 60,
    gap: 10,
  },
  quickActionIconWrapper: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  quickActionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.1,
    textAlign: 'left',
    flex: 1,
  },
  continueScrollContent: {
    paddingLeft: 16,
    paddingRight: 4,
  },
  pillFiltersContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 12,
    gap: 8,
  },
  manageGroupsButton: {
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 16,
    marginTop: 12,
  },
  recentsContainer: {
    backgroundColor: '#000000',
  },
  ungroupedDivider: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginTop: 16,
    marginBottom: 8,
  },
  ungroupedLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#8E8E93',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  noResultsContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 24,
  },
  noResultsText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginTop: 16,
    marginBottom: 8,
  },
  noResultsSubtext: {
    fontSize: 14,
    color: '#8E8E93',
    textAlign: 'center',
  },
  emptyState: {
    alignItems: 'center',
    paddingTop: 20,
    paddingHorizontal: 32,
  },
  emptyIconContainer: {
    width: 80,
    height: 80,
    borderRadius: 40,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
    position: 'relative',
  },
  emptyIconGlow: {
    position: 'absolute',
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: '#98DDE4',
    opacity: 0.1,
  },
  emptyTitle: {
    fontSize: 28,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 8,
    letterSpacing: -0.5,
  },
  emptySubtitle: {
    fontSize: 15,
    color: 'rgba(255, 255, 255, 0.6)',
    textAlign: 'center',
    marginBottom: 24,
    lineHeight: 20,
  },
  emptyButtonContainer: {
    borderRadius: 14,
    overflow: 'hidden',
    shadowColor: '#98DDE4',
    shadowOffset: {
      width: 0,
      height: 8,
    },
    shadowOpacity: 0.3,
    shadowRadius: 16,
    elevation: 10,
    marginBottom: 28,
  },
  emptyButtonBlur: {
    borderRadius: 14,
    overflow: 'hidden',
  },
  emptyButton: {
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emptyButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  emptyHints: {
    gap: 12,
  },
  emptyHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  emptyHintText: {
    color: 'rgba(255, 255, 255, 0.4)',
    fontSize: 13,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: '#000000',
  },
  modalContent: {
    flex: 1,
  },
  modalBody: {
    flex: 1,
  },
  modalBodyContent: {
    paddingHorizontal: spacing(20),
    paddingTop: spacing(32),
    paddingBottom: spacing(40),
  },
  modalSection: {
    marginBottom: spacing(28),
  },
  modalSectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: spacing(8),
  },
  modalSectionTitle: {
    fontSize: fontSize(13),
    fontWeight: theme.typography.fontWeight.semibold,
    color: theme.colors.text.secondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginLeft: spacing(4),
  },
  modalTextActions: {
    flexDirection: 'row',
    gap: spacing(8),
  },
  modalTextAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(4),
    paddingHorizontal: spacing(10),
    paddingVertical: spacing(6),
    borderRadius: theme.borderRadius.md,
    backgroundColor: theme.colors.primary.main,
    shadowColor: theme.colors.primary.main,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  modalTextActionText: {
    fontSize: fontSize(12),
    color: '#FFFFFF',
    fontWeight: theme.typography.fontWeight.semibold,
  },
  modalClearAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(4),
    paddingHorizontal: spacing(10),
    paddingVertical: spacing(6),
    borderRadius: theme.borderRadius.md,
    backgroundColor: '#DC3545',
    shadowColor: '#DC3545',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 3,
  },
  modalClearActionText: {
    fontSize: fontSize(12),
    color: '#FFFFFF',
    fontWeight: theme.typography.fontWeight.semibold,
  },
  modalInputContainer: {
    backgroundColor: theme.colors.card,
    borderRadius: theme.borderRadius.lg,
    borderWidth: 1,
    borderColor: theme.colors.border,
    overflow: 'hidden',
  },
  modalInput: {
    paddingHorizontal: spacing(16),
    paddingVertical: spacing(14),
    fontSize: fontSize(16),
    color: theme.colors.text.primary,
  },
  modalTextAreaContainer: {
    minHeight: moderateScale(180),
  },
  modalTextArea: {
    minHeight: moderateScale(160),
    paddingTop: spacing(14),
    lineHeight: fontSize(16) * 1.4,
  },
  modalCharCount: {
    fontSize: fontSize(13),
    color: theme.colors.text.tertiary,
    marginTop: spacing(8),
    marginLeft: spacing(4),
  },
  modalTips: {
    backgroundColor: `${theme.colors.primary}10`,
    borderRadius: theme.borderRadius.lg,
    padding: spacing(16),
  },
  modalTipRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing(12),
  },
  modalTipText: {
    flex: 1,
    fontSize: fontSize(14),
    color: theme.colors.text.secondary,
    lineHeight: fontSize(14) * 1.4,
  },
  syncIndicatorHero: {
    position: 'absolute',
    top: spacing(12),
    right: spacing(20),
    zIndex: 1,
  },
  syncIndicatorCompact: {
    position: 'absolute',
    top: spacing(12),
    right: spacing(16),
    zIndex: 1,
  },
  sourceTypeContainer: {
    flexDirection: 'row',
    gap: spacing(12),
    marginTop: spacing(8),
  },
  sourceTypeButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing(12),
    paddingHorizontal: spacing(16),
    borderRadius: moderateScale(12),
    borderWidth: 1,
    borderColor: theme.colors.border,
    backgroundColor: theme.colors.surface,
    gap: spacing(8),
  },
  sourceTypeButtonActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  sourceTypeText: {
    fontSize: fontSize(14),
    fontWeight: theme.typography.fontWeight.medium,
    color: theme.colors.text.secondary,
  },
  sourceTypeTextActive: {
    color: '#fff',
  },
  audioPickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing(16),
    borderRadius: moderateScale(12),
    borderWidth: 1,
    borderColor: theme.colors.border,
    borderStyle: 'dashed',
    backgroundColor: theme.colors.surface + '50',
    gap: spacing(12),
    marginTop: spacing(8),
  },
  audioPickerText: {
    fontSize: fontSize(16),
    color: theme.colors.text.primary,
    fontWeight: theme.typography.fontWeight.medium,
  },
  audioFileInfo: {
    fontSize: fontSize(13),
    color: theme.colors.text.secondary,
    marginTop: spacing(8),
    textAlign: 'center',
  },
  audioFormatsText: {
    fontSize: fontSize(12),
    color: theme.colors.text.tertiary,
    marginTop: spacing(8),
    textAlign: 'center',
    fontStyle: 'italic',
  },
  youtubeIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing(10),
    backgroundColor: 'rgba(255, 0, 0, 0.08)',
    paddingVertical: spacing(10),
    paddingHorizontal: spacing(14),
    borderRadius: moderateScale(10),
    marginTop: spacing(12),
    borderWidth: 1,
    borderColor: 'rgba(255, 0, 0, 0.2)',
  },
  youtubeIconBadge: {
    width: 28,
    height: 28,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 0, 0, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  youtubeIndicatorText: {
    fontSize: fontSize(14),
    color: theme.colors.text.primary,
    fontWeight: theme.typography.fontWeight.medium,
  },
  modalHelperText: {
    fontSize: fontSize(13),
    color: theme.colors.text.tertiary,
    marginTop: spacing(10),
    marginLeft: spacing(4),
    lineHeight: fontSize(13) * 1.4,
  },
  fileTypeBadgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing(8),
    marginTop: spacing(12),
  },
  fileTypeBadge: {
    paddingHorizontal: spacing(12),
    paddingVertical: spacing(6),
    backgroundColor: `${theme.colors.primary}20`,
    borderRadius: moderateScale(8),
    borderWidth: 1,
    borderColor: `${theme.colors.primary}40`,
  },
  fileTypeBadgeText: {
    fontSize: fontSize(12),
    color: theme.colors.primary,
    fontWeight: theme.typography.fontWeight.semibold,
    letterSpacing: 0.5,
  },
  fileTypeSeparator: {
    fontSize: fontSize(14),
    color: theme.colors.text.tertiary,
  },
  // Modern Modal Styles
  modernModalSafeArea: {
    flex: 1,
    backgroundColor: '#000000',
  },
  modernModalOverlay: {
    flex: 1,
  },
  modernHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255, 255, 255, 0.1)',
  },
  modernBackButton: {
    padding: 4,
  },
  modernTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: -0.3,
  },
  modernDoneButton: {
    padding: 4,
  },
  modernDoneText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#98DDE4',
  },
  modernDoneTextDisabled: {
    opacity: 0.4,
  },
  modernModalContent: {
    flex: 1,
  },
  modernModalScrollContent: {
    paddingBottom: 100,
  },
  inputFormsContainer: {
    paddingHorizontal: 20,
  },
  // Modern Input Styles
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
  modernYoutubeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: 'rgba(255, 0, 0, 0.08)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 0, 0, 0.2)',
  },
  modernYoutubeIconWrapper: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: 'rgba(255, 0, 0, 0.15)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  modernYoutubeBadgeText: {
    fontSize: 13,
    color: '#FFFFFF',
    fontWeight: '500',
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
  modernDoneButton: {
    marginTop: 32,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.4,
    shadowRadius: 16,
    elevation: 8,
  },
  modernDoneButtonDisabled: {
    opacity: 0.4,
  },
  modernDoneButtonGradient: {
    paddingVertical: 18,
    paddingHorizontal: 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  modernDoneButtonText: {
    fontSize: 17,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: 0.3,
  },
  // Grid Type Selector Styles
  typeSelectorGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    paddingVertical: 20,
    gap: 12,
  },
  typeCard: {
    width: '48%',
    aspectRatio: 1.2,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.08)',
    padding: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  typeCardActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.08)',
    borderColor: 'rgba(152, 221, 228, 0.4)',
    borderWidth: 2,
  },
  typeCardIconWrapper: {
    width: 56,
    height: 56,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  typeCardIconWrapperActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
  },
  typeCardTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 4,
  },
  typeCardTitleActive: {
    color: '#98DDE4',
  },
  typeCardSubtitle: {
    fontSize: 12,
    color: '#8E8E93',
    textAlign: 'center',
  },
  // Horizontal Bar Selector Styles
  typeSelector: {
    paddingVertical: 16,
    paddingHorizontal: 20,
    gap: 12,
  },
  typeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
  },
  typeBarActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    borderColor: 'rgba(152, 221, 228, 0.3)',
  },
  typeBarLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  typeIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  typeIconContainerActive: {
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
  },
  typeTextContainer: {
    flex: 1,
  },
  typeTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 2,
  },
  typeTitleActive: {
    color: '#98DDE4',
  },
  typeSubtitle: {
    fontSize: 13,
    color: '#8E8E93',
  },
  inputScrollView: {
    flex: 1,
  },
  inputScrollContent: {
    padding: 20,
    paddingBottom: 100,
  },
  doneButton: {
    marginTop: 24,
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 5,
  },
  doneButtonDisabled: {
    opacity: 0.5,
  },
  doneButtonGradient: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneButtonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  modernCardsContainer: {
    gap: 14,
  },
  modernCardBorder: {
    borderRadius: 16,
    padding: 1.5,
    shadowColor: 'rgba(152, 221, 228, 0.3)',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.2,
    shadowRadius: 12,
    elevation: 5,
  },
  modernCard: {
    position: 'relative',
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    borderRadius: 16,
    padding: 16,
    paddingRight: 12,
    overflow: 'hidden',
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modernCardIcon: {
    marginRight: 0,
  },
  modernIconGradient: {
    width: 44,
    height: 44,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
  },
  modernCardContent: {
    flex: 1,
    marginLeft: 14,
  },
  modernCardTitle: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
    marginBottom: 2,
    letterSpacing: -0.3,
  },
  modernCardDescription: {
    fontSize: 13,
    color: '#8E8E93',
    lineHeight: 16,
  },
  modernCardChevron: {
    marginLeft: 8,
  },
  modernSupportBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.05)',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.1)',
    alignSelf: 'flex-start',
  },
  modernYoutubeIcon: {
    width: 22,
    height: 22,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 0, 0, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modernSupportText: {
    fontSize: 12,
    color: '#CCCCCC',
    fontWeight: '500',
  },
  modernFileTypeIcons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  modernFileTypeText: {
    fontSize: 11,
    color: '#98DDE4',
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  modernFileTypeSeparator: {
    fontSize: 11,
    color: '#666',
  },
  modernCardFogOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.03)',
    pointerEvents: 'none',
  },
  // Bottom Sheet Styles
  bottomSheetOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  bottomSheetBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  bottomSheet: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    overflow: 'hidden',
    maxHeight: '80%',
  },
  bottomSheetBlur: {
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingTop: 12,
    paddingBottom: 40,
    paddingHorizontal: 24,
    backgroundColor: 'rgba(20, 20, 20, 0.95)',
  },
  bottomSheetHandle: {
    width: 40,
    height: 5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.3)',
    alignSelf: 'center',
    marginBottom: 20,
  },
  bottomSheetTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
    marginBottom: 24,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  bottomSheetContent: {
    gap: spacing(16),
  },
  bottomSheetButton: {
    marginTop: spacing(12),
    borderRadius: 16,
    overflow: 'hidden',
    shadowColor: '#98DDE4',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 12,
    elevation: 5,
  },
  bottomSheetButtonDisabled: {
    opacity: 0.5,
  },
  bottomSheetButtonGradient: {
    paddingVertical: 16,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomSheetButtonText: {
    fontSize: 17,
    fontWeight: '600',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  // Keyboard Accessory Styles
  keyboardAccessory: {
    backgroundColor: 'rgba(28, 28, 30, 0.98)',
    borderTopWidth: 0.5,
    borderTopColor: 'rgba(255, 255, 255, 0.1)',
    paddingHorizontal: 16,
    paddingVertical: 8,
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  keyboardDoneButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(152, 221, 228, 0.15)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.3)',
  },
  keyboardDoneText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#98DDE4',
  },
});
