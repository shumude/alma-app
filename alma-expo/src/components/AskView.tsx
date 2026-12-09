import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  InputAccessoryView,
  Alert,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Source, SummaryNode, Citation, isApiError } from '../types';
import { api, ImageData } from '../services/api';
import { supabase } from '../config/supabase';
import { storageService } from '../services/storage';
import { showCompressionAlert } from '../utils/compressionAlert';
import AlmaInlineNotice from './AlmaInlineNotice';
import { ragService, MAX_CONTEXT_LENGTH_APPLE_FM } from '../services/ragSearch';
import { localStorageService } from '../services/localStorage';
import { llmRouter } from '../services/llmRouter';
import { loadPhotosAsBase64 } from '../services/imageLoader';
import { PremiumGate } from './PremiumGate';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Markdown from 'react-native-markdown-display';
import { AdModal } from './AdModal';
import { useUsageTracking } from '../contexts/UsageTrackingContext';

const ASK_INPUT_ACCESSORY_ID = 'askInputAccessory';
const CONVERSATION_EXPIRY_DAYS = 7;
const CONVERSATION_STORAGE_KEY = 'qa_conversations';
const CONTEXT_WINDOW_SIZE = 14; // Send last 14 messages + current question to API

interface AskViewProps {
  source: Source;
  selectedNode: SummaryNode | null;
  nodes: SummaryNode[];
  onHeightChange?: (height: number) => void;
}

interface QAHistory {
  question: string;
  answer: string;
  citations: Citation[];
  scope: 'section' | 'doc';
  confidence?: string;
  context_used?: string;
}

interface StoredConversation {
  sourceId: string;
  history: QAHistory[];
  lastUpdated: number; // timestamp
}

// Helper functions for conversation storage
const loadConversations = async (): Promise<Map<string, StoredConversation>> => {
  try {
    const data = await AsyncStorage.getItem(CONVERSATION_STORAGE_KEY);
    if (!data) return new Map();

    const parsed = JSON.parse(data) as StoredConversation[];
    const now = Date.now();
    const expiryMs = CONVERSATION_EXPIRY_DAYS * 24 * 60 * 60 * 1000;

    // Filter out expired conversations (older than 7 days since last update)
    const valid = parsed.filter(conv => {
      const age = now - conv.lastUpdated;
      return age < expiryMs;
    });

    // Convert to Map for easier lookup
    const map = new Map<string, StoredConversation>();
    valid.forEach(conv => map.set(conv.sourceId, conv));

    // If we filtered any out, save the cleaned list
    if (valid.length !== parsed.length) {
      await saveConversations(map);
    }

    return map;
  } catch (error) {
    console.error('Failed to load conversations:', error);
    return new Map();
  }
};

const saveConversations = async (conversations: Map<string, StoredConversation>) => {
  try {
    const array = Array.from(conversations.values());
    await AsyncStorage.setItem(CONVERSATION_STORAGE_KEY, JSON.stringify(array));
  } catch (error) {
    console.error('Failed to save conversations:', error);
  }
};

export default function AskView({ source, selectedNode, nodes }: AskViewProps) {
  const insets = useSafeAreaInsets();
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [history, setHistory] = useState<QAHistory[]>([]);
  const scrollViewRef = useRef<ScrollView>(null);
  const scope = 'doc'; // Always use doc scope with RAG
  const [showContentPrepNotice, setShowContentPrepNotice] = useState(false);
  const [contentPrepMessage, setContentPrepMessage] = useState('');
  const noticeTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [sourceImages, setSourceImages] = useState<ImageData[]>([]);
  const [isPremium, setIsPremium] = useState(false);
  const [showPremiumGate, setShowPremiumGate] = useState(false);
  const [isLoadingImages, setIsLoadingImages] = useState(false);
  const [showAdModal, setShowAdModal] = useState(false);
  const [adModalMessage, setAdModalMessage] = useState<string>();
  const pendingAskRetry = useRef<() => void>();
  const { refreshUsage } = useUsageTracking();

  // Load conversation history for this source
  useEffect(() => {
    const loadHistory = async () => {
      const conversations = await loadConversations();
      const stored = conversations.get(source.id);
      if (stored) {
        setHistory(stored.history);
      } else {
        setHistory([]);
      }
    };
    loadHistory();
  }, [source.id]);

  useEffect(() => {
    return () => {
      if (noticeTimeoutRef.current) {
        clearTimeout(noticeTimeoutRef.current);
      }
    };
  }, []);

  // Auto-scroll to bottom when history updates
  useEffect(() => {
    try {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    } catch {}
  }, [history]);

  // Load images for photo sources and check premium status
  useEffect(() => {
    const loadPhotoImages = async () => {
      // Check premium status
      try {
        const { data: { user } } = await supabase.auth.getUser();
        if (user) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('is_premium')
            .eq('id', user.id)
            .single();
          setIsPremium(profile?.is_premium || false);
        }
      } catch (error) {
        console.error('Error checking premium status:', error);
      }

      // Load images if photo source
      if (source.type === 'photo' && source.photo_content_ids && source.photo_content_ids.length > 0) {
        try {
          setIsLoadingImages(true);
          const images = await loadPhotosAsBase64(source.photo_content_ids);
          setSourceImages(images);
        } catch (error) {
          console.error('Error loading photo images:', error);
          Alert.alert('Error', 'Failed to load photos. Please try again.');
        } finally {
          setIsLoadingImages(false);
        }
      }
    };

    loadPhotoImages();
  }, [source.id, source.type, source.photo_content_ids]);

  const triggerContentPrepNotice = (message: string) => {
    setContentPrepMessage(message);
    setShowContentPrepNotice(true);

    if (noticeTimeoutRef.current) {
      clearTimeout(noticeTimeoutRef.current);
    }

    const duration = 5000 + Math.floor(Math.random() * 5001);
    noticeTimeoutRef.current = setTimeout(() => {
      setShowContentPrepNotice(false);
      noticeTimeoutRef.current = null;
    }, duration);
  };

  const clearConversation = () => {
    Alert.alert(
      'Clear Conversation',
      'This will permanently delete all conversation history for this source. You can never get it back.',
      [
        {
          text: 'Cancel',
          style: 'cancel'
        },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: async () => {
            // Clear from UI
            setHistory([]);

            // Clear from storage
            const conversations = await loadConversations();
            conversations.delete(source.id);
            await saveConversations(conversations);
          }
        }
      ]
    );
  };

  const askQuestion = async (questionOverride?: string) => {
    const currentQuestion = questionOverride || question;
    console.log('[ASK] askQuestion called with override:', questionOverride, 'question state:', question, 'currentQuestion:', currentQuestion);
    if (!currentQuestion.trim()) {
      console.log('[ASK] No question to ask, returning');
      return;
    }
    setLoading(true);
    try {
      let scopeText = '';
      let ragMetadata: any = null;

      // For photo sources, skip text loading and use images directly
      if (source.type !== 'photo') {
        if (scope === 'section' && selectedNode) {
          scopeText = selectedNode.text;
        } else {
          // Load full content for RAG processing
        const { storageSettings } = await import('../services/storageSettings');
        await storageSettings.loadSettings();
        const isLocalMode = storageSettings.isLocalOnly();

        let fullContent = '';
        try {
          console.log('🔍 [ASK-RAG] Loading content for:', source.id);

          // Always load ORIGINAL uncompressed content for RAG indexing
          // RAG will do its own smart chunking and retrieval

          // Try local storage first
          const sourceData = await localStorageService.loadSourceMetadata(source.id);
          if (sourceData?.content_id) {
            fullContent = await storageService.downloadContentById(sourceData.content_id);
            console.log('🔍 [ASK-RAG] Loaded original content (local or cloud fallback)');
          } else {
            // Fallback: Load ORIGINAL from cloud (not compressed version)
            console.warn('⚠️ [ASK-RAG] No local content found, loading original from cloud...');

            try {
              // Get source metadata from cloud
              const { data: cloudSource, error: sourceError } = await supabase
                .from('sources')
                .select('id, content_id, user_id')
                .eq('id', source.id)
                .single();

              if (sourceError || !cloudSource) {
                throw new Error(`Source not found in cloud: ${sourceError?.message}`);
              }

              // Download original content from cloud storage (fixed path)
              const userId = cloudSource.user_id;
              const sourcePath = `${userId}/sources/${source.id}.txt`;

              console.log(`🔍 [ASK-RAG] Downloading original from: ${sourcePath}`);

              const { data: urlData, error: urlError } = await supabase.storage
                .from('alma-uploads')
                .createSignedUrl(sourcePath, 60);

              if (urlError || !urlData?.signedUrl) {
                throw new Error(`Failed to get content URL: ${urlError?.message}`);
              }

              const response = await fetch(urlData.signedUrl);
              if (!response.ok) {
                throw new Error(`Failed to fetch content: ${response.status}`);
              }

              fullContent = await response.text();
              console.log('🔍 [ASK-RAG] Loaded original content from cloud');
            } catch (cloudError) {
              console.error('❌ [ASK-RAG] Failed to load original from cloud:', cloudError);
              throw new Error('Could not load original content for RAG indexing');
            }
          }

          const originalContentLength = fullContent.length;
          console.log(`✅ [ASK-RAG] Content loaded (${originalContentLength.toLocaleString()} chars)`);

          // Check if we need to use RAG (content > 2000 chars)
          if (fullContent.length > 2000) {
            console.log('🔍 [ASK-RAG] Using RAG retrieval for large content');

            // Check if index exists, if not create it
            const hasIndex = await localStorageService.hasRAGIndex(source.id);
            if (!hasIndex) {
              console.log('🔍 [ASK-RAG] Creating new RAG index...');

              const chunkIndex = await ragService.indexSource(
                source.id,
                fullContent,
                source.title
              );

              // Save index to local storage for future use
              await localStorageService.saveRAGIndex(source.id, chunkIndex);
              console.log(`✅ [ASK-RAG] Index created with ${chunkIndex.chunks.length} chunks`);
            } else {
              console.log('🔍 [ASK-RAG] Loading existing RAG index...');
              const cachedIndex = await localStorageService.loadRAGIndex(source.id);
              if (cachedIndex) {
                await ragService.loadIndex(cachedIndex);
                console.log(`✅ [ASK-RAG] Index loaded with ${cachedIndex.chunks?.length || 0} chunks`);
              }
            }

            // Use RAG to get relevant context
            // Check which model will be used to determine context limit
            const useAppleFM = await llmRouter.willUseAppleFM();
            const maxContextLength = useAppleFM ? MAX_CONTEXT_LENGTH_APPLE_FM : 12000;

            console.log(`🔀 [ASK-RAG] Will use ${useAppleFM ? 'Apple FM' : 'Cloud API'}, max context: ${maxContextLength} chars`);

            const ragContext = await ragService.prepareContext(
              source.id,
              currentQuestion.trim(),
              fullContent,
              { maxContextLength }
            );

            // Format context for LLM
            scopeText = ragService.formatContextForLLM(ragContext);

            // Calculate percentage of source being sent
            const percentageUsed = ((ragContext.contextLength / originalContentLength) * 100).toFixed(1);

            ragMetadata = {
              method: ragContext.retrievalMethod,
              chunksUsed: ragContext.chunks.length,
              contextLength: ragContext.contextLength,
              originalLength: originalContentLength,
              percentageUsed: `${percentageUsed}%`,
            };

            // Estimate tokens (rough: 1 token ≈ 4 chars)
            const estimatedTokens = Math.ceil(ragContext.contextLength / 4);

            console.log(`📊 [ASK-RAG] Context Stats:`);
            console.log(`   Max context: 12k chars (~3k tokens)`);
            console.log(`   Original source: ${originalContentLength.toLocaleString()} chars`);
            console.log(`   Sending to API: ${ragContext.contextLength.toLocaleString()} chars (~${estimatedTokens} tokens)`);
            console.log(`   Percentage used: ${percentageUsed}% of source`);
            console.log(`   Chunks used: ${ragContext.chunks.length} (topK: 4)`);
            console.log(`   Reduction: ${(100 - parseFloat(percentageUsed)).toFixed(1)}% smaller`);
          } else {
            // Small content - use full text
            console.log('✅ [ASK-RAG] Content small enough, using full text');
            scopeText = fullContent;
            ragMetadata = {
              method: 'full_source',
              contextLength: fullContent.length,
              originalLength: originalContentLength,
              percentageUsed: '100%',
            };
            console.log(`📊 [ASK-RAG] Sending full source: ${originalContentLength.toLocaleString()} chars (100%)`);
          }
        } catch (error) {
          console.error('❌ [ASK-RAG] Failed to prepare context:', error);
          // DO NOT fallback to sending entire content on RAG failure
          // Instead, add error message to history and return
          const errorEntry: QAHistory = {
            question: currentQuestion,
            answer: "Sorry, I couldn't process this question due to a technical issue with the content indexing. Please try asking your question again, or try a different question.",
            citations: [],
            scope: scope,
            confidence: 'low',
            context_used: 'error',
          };
          const updatedErrorHistory = [...history, errorEntry];
          setHistory(updatedErrorHistory);

          // Save error conversation to AsyncStorage
          const conversations = await loadConversations();
          conversations.set(source.id, {
            sourceId: source.id,
            history: updatedErrorHistory,
            lastUpdated: Date.now()
          });
          await saveConversations(conversations);

          setQuestion('');
          setLoading(false);
          return; // Exit early without calling API
        }
      }
      } // Close the if (source.type !== 'photo') block

      // Prepare chat history for context (send last 14 + current question)
      const chatHistory = history.slice(-CONTEXT_WINDOW_SIZE).map(item => ({
        question: item.question,
        answer: item.answer
      }));

      // Get userId from current session
      const { data: { user } } = await supabase.auth.getUser();
      const userId = user?.id;

      // Always use api.qa() to enforce limits on both text and photo asks
      // Pass images only if this is a photo source
      const result = await api.qa(
        currentQuestion,
        scopeText,
        chatHistory,
        source.type === 'photo' && sourceImages.length > 0 ? sourceImages : undefined,
        source.id,
        userId
      );

      console.log('[ASK] Result:', JSON.stringify(result));
      console.log('[ASK] isApiError:', isApiError(result));

      // Check for ask limit error
      if (isApiError(result)) {
        console.log('[ASK] Error detected:', result.error, 'ErrorData:', result.errorData);

        // Check for insufficient credits
        if (result.error === 'insufficient_credits' || result.errorData?.error === 'insufficient_credits') {
          // Store retry function with the current question
          pendingAskRetry.current = () => askQuestion(currentQuestion);

          // Store the custom error message from backend
          setAdModalMessage(result.errorData?.message || result.message);

          // Show ad modal
          setShowAdModal(true);
          setLoading(false);
          // Don't clear question yet - will clear after successful retry or modal close
          return;
        }

        if (result.errorData?.error === 'ask_limit_reached') {
          setLoading(false);
          setQuestion('');
          Alert.alert(
            'Ask Limit Reached',
            result.errorData.message || 'You\'ve reached your question limit. Upgrade to Plus for unlimited questions.',
            [{ text: 'OK' }]
          );
          return;
        }
      }

      // Ensure we have an answer before proceeding
      const answer = result.answer || "I don't have enough context to answer confidently.";

      const qaEntry: QAHistory = {
        question: currentQuestion,
        answer: answer,
        citations: [],
        scope: scope,
      };

      const updatedHistory = [...history, qaEntry];
      setHistory(updatedHistory);

      // Save conversation to AsyncStorage
      const conversations = await loadConversations();
      conversations.set(source.id, {
        sourceId: source.id,
        history: updatedHistory,
        lastUpdated: Date.now()
      });
      await saveConversations(conversations);

      setQuestion('');
    } catch (error) {
      console.error('Failed to get answer:', error);
    } finally {
      setLoading(false);
    }
  };

  const findNodeByPath = (path: string) => {
    return nodes.find((node) => node.path === path);
  };

  const getConfidenceColor = (confidence: string) => {
    switch (confidence) {
      case 'high': return '#98DDE4';
      case 'medium': return 'rgba(152, 221, 228, 0.7)';
      case 'low': return 'rgba(152, 221, 228, 0.4)';
      default: return '#666';
    }
  };

  const getConfidenceIcon = (confidence: string) => {
    switch (confidence) {
      case 'high': return '●';
      case 'medium': return '●';
      case 'low': return '●';
      default: return '●';
    }
  };

  const getContextIcon = (context: string) => {
    switch (context) {
      case 'source_text': return '📄';
      case 'chat_history': return '💬';
      case 'both': return '📄💬';
      case 'model_knowledge': return '🧠';
      default: return '❓';
    }
  };

  const getContextLabel = (context: string) => {
    switch (context) {
      case 'source_text': return 'From source';
      case 'chat_history': return 'From conversation';
      case 'both': return 'From source + conversation';
      case 'model_knowledge': return 'From general knowledge';
      default: return 'Unknown source';
    }
  };

  const renderCitation = (citation: Citation, index: number) => {
    return (
      <View key={citation.path || index} style={styles.citation}>
        <Ionicons name="bookmark-outline" size={12} color="#98DDE4" />
        <Text style={styles.citationText}>
          {citation.excerpt || `Section ${citation.path}`}
        </Text>
      </View>
    );
  };

  const renderQAItem = (item: QAHistory, index: number) => (
    <View key={index} style={styles.qaItem}>
      <View style={styles.questionContainer}>
        <Ionicons name="help-circle-outline" size={16} color="rgba(255, 255, 255, 0.7)" />
        <Text style={styles.question}>{item.question}</Text>
      </View>

      <View style={styles.answerContainer}>
        <Markdown style={markdownStyles}>{item.answer}</Markdown>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Scrollable History */}
      <ScrollView ref={scrollViewRef} style={styles.historyContainer} contentContainerStyle={{ paddingBottom: 80 }}>
        {history.length === 0 ? (
          <View style={styles.emptyState}>
            <Ionicons name="chatbubbles-outline" size={64} color="rgba(152, 221, 228, 0.5)" />
            <Text style={styles.emptyText}>No questions yet</Text>
            <Text style={styles.emptySubtext}>
              Ask a question about the content
            </Text>
          </View>
        ) : (
          <>
            {history.map((item, index) => renderQAItem(item, index))}
          </>
        )}
      </ScrollView>

      <AlmaInlineNotice
        visible={showContentPrepNotice}
        message={contentPrepMessage}
        topOffset={30}
        onHidden={() => {
          setShowContentPrepNotice(false);
          setContentPrepMessage('');
          if (noticeTimeoutRef.current) {
            clearTimeout(noticeTimeoutRef.current);
            noticeTimeoutRef.current = null;
          }
        }}
      />


      {/* Loading state for images */}
      {isLoadingImages && source.type === 'photo' && (
        <View style={styles.loadingOverlay}>
          <ActivityIndicator size="large" color="#98DDE4" />
          <Text style={styles.loadingText}>Loading photos...</Text>
        </View>
      )}

      {/* Clear button positioned at top left like close button */}
      <TouchableOpacity
        style={[styles.clearButtonAbsolute, styles.buttonCircleBackground]}
        onPress={clearConversation}
        disabled={history.length === 0}
      >
        <Ionicons
          name="trash-outline"
          size={24}
          color={history.length === 0 ? "rgba(255, 255, 255, 0.2)" : "rgba(255, 255, 255, 0.6)"}
        />
      </TouchableOpacity>

      {/* Fixed Input Bar - Always visible at bottom */}
      <View style={styles.inputAccessoryContainer}>
        <View style={styles.inputContainer}>
          <TextInput
            style={styles.input}
            value={question}
            onChangeText={setQuestion}
            placeholder="Ask a question..."
            placeholderTextColor="rgba(255, 255, 255, 0.4)"
            multiline={false}
            editable={!loading}
            returnKeyType="send"
            onSubmitEditing={() => askQuestion()}
            blurOnSubmit={false}
            autoFocus
          />
          <TouchableOpacity
            style={styles.sendButton}
            onPress={() => askQuestion()}
            disabled={loading || !question.trim()}
          >
            {loading ? (
              <ActivityIndicator size="small" color="rgba(255, 255, 255, 0.8)" />
            ) : (
              <Ionicons
                name="arrow-up-circle-sharp"
                size={32}
                color={question.trim() ? "rgba(255, 255, 255, 0.9)" : "rgba(255, 255, 255, 0.3)"}
              />
            )}
          </TouchableOpacity>
        </View>
      </View>

      {/* Ad Modal for insufficient credits */}
      <AdModal
        visible={showAdModal}
        message={adModalMessage}
        onClose={() => {
          setShowAdModal(false);
          setQuestion(''); // Clear question when modal closes without watching ad
        }}
        onAdWatched={async () => {
          console.log('Ad watched, refreshing usage and retrying ask');
          await refreshUsage();

          // Clear the question field before retry
          setQuestion('');

          // Retry the pending action
          if (pendingAskRetry.current) {
            pendingAskRetry.current();
            pendingAskRetry.current = undefined;
          }

          // Don't close modal automatically - let user use the close button
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  historyContainer: {
    flex: 1,
    paddingHorizontal: 16,
    paddingTop: 8,
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 80,
  },
  emptyText: {
    fontSize: 15,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.6)',
    marginTop: 16,
  },
  emptySubtext: {
    fontSize: 13,
    color: 'rgba(255, 255, 255, 0.4)',
    marginTop: 6,
  },
  qaItem: {
    marginBottom: 12,
    padding: 14,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.06)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  questionContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginBottom: 10,
    gap: 8,
  },
  question: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
    lineHeight: 18,
  },
  answerContainer: {
    paddingLeft: 24,
  },
  answer: {
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  citationsContainer: {
    marginTop: 12,
  },
  citationsLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: '#666',
    marginBottom: 6,
  },
  citationsList: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  citation: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(152, 221, 228, 0.1)',
    borderWidth: 1,
    borderColor: 'rgba(152, 221, 228, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
  },
  citationText: {
    fontSize: 11,
    color: '#98DDE4',
  },
  metadataContainer: {
    paddingLeft: 26,
    marginTop: 10,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  scopeLabel: {
    fontSize: 10,
    color: '#666',
    fontWeight: '500',
  },
  metadataLabel: {
    fontSize: 10,
    color: '#666',
    fontWeight: '500',
  },
  keyboardContainer: {
    backgroundColor: 'transparent',
  },
  clearButtonAbsolute: {
    position: 'absolute',
    left: 8,
    top: -16,
    zIndex: 10,
  },
  buttonCircleBackground: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  inputAccessoryContainer: {
    backgroundColor: 'transparent',
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: Platform.select({ ios: 32, default: 12 }),
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingLeft: 18,
    paddingRight: 6,
    paddingVertical: 6,
    borderRadius: 50,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.25)',
    gap: 8,
    height: 44,
  },
  input: {
    flex: 1,
    fontSize: 15,
    color: 'rgba(255, 255, 255, 0.95)',
    paddingVertical: 0,
  },
  sendButton: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 32,
    height: 32,
  },
  sendButtonDisabled: {
    opacity: 1,
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
  },
  loadingText: {
    marginTop: 16,
    fontSize: 16,
    color: '#98DDE4',
    fontWeight: '600',
  },
});

const markdownStyles = StyleSheet.create({
  body: {
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.7)',
  },
  heading1: {
    fontSize: 16,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 8,
    marginBottom: 4,
  },
  heading2: {
    fontSize: 15,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.9)',
    marginTop: 6,
    marginBottom: 3,
  },
  strong: {
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.85)',
  },
  em: {
    fontStyle: 'italic',
    color: 'rgba(255, 255, 255, 0.75)',
  },
  bullet_list: {
    marginTop: 4,
    marginBottom: 4,
  },
  ordered_list: {
    marginTop: 4,
    marginBottom: 4,
  },
  list_item: {
    flexDirection: 'row',
    marginBottom: 2,
  },
  bullet_list_icon: {
    fontSize: 13,
    lineHeight: 18,
    color: 'rgba(255, 255, 255, 0.5)',
    marginRight: 6,
  },
  code_inline: {
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    color: '#98DDE4',
    paddingHorizontal: 4,
    paddingVertical: 2,
    borderRadius: 3,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
  },
  code_block: {
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    padding: 8,
    borderRadius: 6,
    marginTop: 6,
    marginBottom: 6,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    fontSize: 12,
    color: '#98DDE4',
  },
  paragraph: {
    marginTop: 0,
    marginBottom: 6,
  },
});
