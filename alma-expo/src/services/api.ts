import { supabase } from '../config/supabase';
import { SummaryNode, Citation, ApiResponse, isApiError, FlashcardsData, QuizData } from '../types';
import { TTSVoice } from './ttsSettings';
import { safeApiCall, addApiCallBreadcrumb } from '../utils/safeApi';

const EDGE_FUNCTIONS_URL = `${process.env.EXPO_PUBLIC_SUPABASE_URL || ''}/functions/v1`;

// Type for image data passed to multimodal AI features
export interface ImageData {
  base64: string;
  mimeType: string;
}

// Cleanup function for placeholder sources - no cleanup needed since they serve as podcast references
async function cleanupPlaceholderSource(sourceId: string): Promise<void> {
  try {
    console.log(`🧹 [CLEANUP] Checking source ${sourceId} type`);

    const { data: source, error: sourceError } = await supabase
      .from('sources')
      .select('id, type')
      .eq('id', sourceId)
      .single();

    if (sourceError || !source) {
      console.log(`🧹 [CLEANUP] Source ${sourceId} not found, skipping cleanup`);
      return;
    }

    if (source.type !== 'local_podcast_placeholder') {
      console.log(`🧹 [CLEANUP] Source ${sourceId} is type '${source.type}', no cleanup needed`);
      return;
    }

    console.log(`🧹 [CLEANUP] Source ${sourceId} is a placeholder, preserving for podcast history`);

    // Placeholder sources are preserved to maintain podcast history
    // They serve as lightweight references to completed podcasts
    // Future admin cleanup: DELETE FROM sources WHERE type = 'local_podcast_placeholder';
    console.log(`✅ [CLEANUP] Placeholder source ${sourceId} preserved (podcast history intact)`);

  } catch (cleanupError) {
    console.error(`🧹 [CLEANUP] Error during placeholder source cleanup:`, cleanupError);
  }
}

async function fetchWithAuth(url: string, options: RequestInit = {}) {
  const { data: { session } } = await supabase.auth.getSession();

  if (!session?.access_token) {
    throw new Error('No active session. Please log in again.');
  }

  const token = session.access_token;

  return fetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${token}`,
      ...options.headers,
    },
  });
}


export const api = {
  async summarize(text: string, level: number = 1): Promise<ApiResponse<{ nodes: SummaryNode[] }>> {
    try {
      const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/summarize`, {
        method: 'POST',
        body: JSON.stringify({ text, level }),
      });
      
      const data = await response.json();
      return data;
    } catch (error) {
      return { error: 'Failed to summarize text' };
    }
  },

  async expand(text: string, path: string, parentContent?: string): Promise<ApiResponse<{ children: SummaryNode[] }>> {
    try {
      const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/expand`, {
        method: 'POST',
        body: JSON.stringify({ text, path, parentContent }),
      });
      
      const data = await response.json();
      return data;
    } catch (error) {
      return { error: 'Failed to expand node' };
    }
  },

  async generateOutline(content: string, depth: number = 1, sourceId: string, images?: ImageData[]): Promise<ApiResponse<{ nodes: SummaryNode[]; sourceId: string }>> {
    return safeApiCall(
      async () => {
        // Get userId from current session for cost tracking
        const { data: { user } } = await supabase.auth.getUser();
        const userId = user?.id;

        addApiCallBreadcrumb('generate-outline', { sourceId, depth, hasImages: !!images });

        const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/generate-outline`, {
          method: 'POST',
          body: JSON.stringify({ content, depth, sourceId, images, userId }),
        });

        const data = await response.json();
        return data;
      },
      { error: 'Failed to generate outline' }
    );
  },

  async generateNotes(content: string, depth: number = 2, sourceId: string, images?: ImageData[]): Promise<ApiResponse<{ content: string }>> {
    return safeApiCall(
      async () => {
        // Get userId from current session for cost tracking
        const { data: { user } } = await supabase.auth.getUser();
        const userId = user?.id;

        addApiCallBreadcrumb('generate-notes', { sourceId, depth, hasImages: !!images });

        const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/generate-notes`, {
          method: 'POST',
          body: JSON.stringify({ content, depth, sourceId, images, userId }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error('[API] Generate notes error response:', errorText);
          return { error: `Server error: ${response.status}` };
        }

        const data = await response.json();
        return data;
      },
      { error: 'Failed to generate notes' }
    );
  },

  async qa(
    question: string,
    scopeText: string,
    chatHistory?: Array<{ question: string; answer: string }>,
    images?: ImageData[],
    sourceId?: string,
    userId?: string
  ): Promise<ApiResponse<{ answer: string }>> {
    return safeApiCall(
      async () => {
        addApiCallBreadcrumb('qa', {
          sourceId,
          hasImages: !!images,
          chatHistoryLength: chatHistory?.length || 0,
        });

        const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/qa`, {
          method: 'POST',
          body: JSON.stringify({ question, scopeText, chatHistory, images, sourceId, userId }),
        });

        // Handle error responses (402 for limits, 500 for server errors)
        if (!response.ok) {
          const contentType = response.headers.get('content-type');

          // Check if response is JSON (limit errors return JSON)
          if (contentType?.includes('application/json')) {
            const errorData = await response.json();
            return {
              error: errorData.error || 'ask_limit_reached',
              errorData: errorData // Pass full error data including message, used, limit
            };
          }

          // Plain text errors (old style)
          const text = await response.text();
          return { error: text || 'Failed to get answer' };
        }

        const text = await response.text();
        return { answer: (text || '').trim() };
      },
      { error: 'Failed to get answer' }
    );
  },

  // DEPRECATED: Use convertAndTranscribe instead
  async transcribe(fileUrl: string): Promise<ApiResponse<{ jobId: string }>> {
    console.warn('⚠️ [TRANSCRIBE] DEPRECATED: Use convertAndTranscribe instead of transcribe');
    return { error: 'transcribe endpoint is deprecated, use convertAndTranscribe' };
  },

  // DEPRECATED: Use convertAndTranscribe with async mode instead
  async transcribeStatus(jobId: string): Promise<ApiResponse<{ status: 'processing' | 'complete' | 'failed'; transcriptPtr?: string; output?: string }>> {
    console.warn('⚠️ [TRANS-STATUS] DEPRECATED: Use convertAndTranscribe with async mode instead of transcribeStatus');
    return { error: 'transcribeStatus endpoint is deprecated, use convertAndTranscribe async mode' };
  },

  async convertAndTranscribe(src: { bucket: string; path: string }, options?: {
    format?: 'flac' | 'wav' | 'mp3';
    mode?: 'sync' | 'async';
    replicate?: {
      input?: {
        task?: string;
        language?: string;
        timestamp?: string;
        [key: string]: any;
      };
    };
  }): Promise<ApiResponse<{
    ok: boolean;
    mode: string;
    convert: { bucket: string; path: string };
    predictionId: string;
    status: 'starting' | 'processing' | 'queued' | 'succeeded' | 'failed' | 'canceled';
    output?: { text: string; chunks?: any[] };
    error?: string;
  }>> {
    try {
      const { format = 'wav', mode = 'sync', replicate } = options || {};
      
      console.log('📤 [CONVERT-TRANSCRIBE] Request:', {
        src,
        format,
        mode,
        replicate
      });
      
      const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/convert-and-transcribe?mode=${mode}`, {
        method: 'POST',
        body: JSON.stringify({
          src,
          format,
          replicate
        }),
      });
      
      console.log('📥 [CONVERT-TRANSCRIBE] Response status:', response.status);
      
      const data = await response.json();
      console.log('📥 [CONVERT-TRANSCRIBE] Response data:', JSON.stringify(data));
      
      return data;
    } catch (error) {
      console.error('❌ [CONVERT-TRANSCRIBE] Error:', error);
      return { error: 'Failed to convert and transcribe audio' };
    }
  },

  async podcastOutline(
    sourceId: string,
    durationTargetMin: number,
    focusPaths?: string[],
    excludeKeywords?: string[],
    content?: string,
    images?: ImageData[]
  ): Promise<ApiResponse<{ segments: Array<{ label: string; summary: string; suggestedPaths: string[]; estSeconds: number }> }>> {
    try {
      const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/podcast-outline`, {
        method: 'POST',
        body: JSON.stringify({ sourceId, durationTargetMin, focusPaths, excludeKeywords, content, images }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ [PODCAST-OUTLINE] API error:', errorText);

        // Try to parse error response to preserve error type (e.g., insufficient_credits)
        try {
          const errorData = JSON.parse(errorText);
          if (errorData.error) {
            return errorData; // Return the full error object with error type
          }
        } catch (e) {
          // If JSON parsing fails, fall through to generic error
        }

        return { error: 'Failed to generate podcast outline' };
      }

      const data = await response.json();
      return data;
    } catch (error) {
      return { error: 'Failed to generate podcast outline' };
    }
  },

  async podcastScript(
    outlineId: string,
    sourceId: string,
    segments?: Array<{ label: string; summary: string; suggestedPaths: string[]; estSeconds: number; speakerStyle: string; detailLevel?: string; guidance?: string }>,
    sourceContent?: string,
    speakingStyle?: string,
    globalGuidance?: string,
    durationMinutes?: number,
    images?: ImageData[]
  ): Promise<ApiResponse<{ scriptId: string; scriptLines: Array<{ speaker: string; voice: string; text: string; estSeconds: number; segmentIndex: number; style: string }>; totalEstSeconds: number; totalWords: number; segmentCount: number; actualMinutes: number }>> {
    try {
      const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/podcast-script`, {
        method: 'POST',
        body: JSON.stringify({ outlineId, sourceId, segments, sourceContent, speakingStyle, globalGuidance, durationMinutes, images }),
      });

      const data = await response.json();
      return data;
    } catch (error) {
      return { error: 'Failed to generate 2-person podcast script' };
    }
  },

  async synthesizeSpeech(
    text: string,
    voice?: TTSVoice,
    speed?: number,
    sourceId?: string,
    voices?: string[]
  ): Promise<ApiResponse<{ 
    audio: string; 
    format: string; 
    voice: string; 
    voices?: string[];
    speed: number;
    input_length?: number;
    cost?: number;
    hash?: string;
    cached?: boolean;
  }>> {
    try {
      const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/kokoro-tts`, {
        method: 'POST',
        body: JSON.stringify({ 
          text: text.trim(),
          voice: voice || 'af_heart',
          voices: voices,
          speed: speed || 1.0,
          output_format: 'mp3',
          source_id: sourceId
        }),
      });
      
      const data = await response.json();
      return data;
    } catch (error) {
      console.error('❌ [TTS] Failed to synthesize speech:', error);
      return { error: 'Failed to synthesize speech' };
    }
  },

  async generatePodcastAudio(
    scriptLines: Array<{ speaker: string; voice: string | string[]; text: string; estSeconds: number; segmentIndex: number; style: string }>,
    speed?: number
  ): Promise<ApiResponse<{
    audio: string;
    format: string;
    duration: number;
    segments: number;
    voiceCount: number;
    hostVoice: string;
    expertVoice: string;
    speed: number;
    audioSegments: Array<{ speaker: string; voice: string; duration: number; segmentIndex: number; textPreview: string }>;
  }>> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id;

      if (!userId) {
        return { error: 'User not authenticated' };
      }

      const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/podcast-audio`, {
        method: 'POST',
        body: JSON.stringify({
          scriptLines,
          speed: speed || 1.0,
          userId
        }),
      });

      const data = await response.json();
      return data;
    } catch (error) {
      console.error('❌ [PODCAST-AUDIO] Failed to generate 2-person podcast audio:', error);
      return { error: 'Failed to generate 2-person podcast audio' };
    }
  },

  // Podcast Job Management
  async createPodcastJob(
    sourceId: string,
    title: string,
    outlineData: any
  ): Promise<ApiResponse<{ podcastId: string; status: string }>> {
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id;

      if (!userId) {
        return { error: 'User not authenticated' };
      }

      // Debug: Check if source exists before creating podcast record
      console.log('🔍 [PODCAST-JOB] Checking if source exists:', sourceId);
      const { data: sourceCheck, error: sourceCheckError } = await supabase
        .from('sources')
        .select('id, title')
        .eq('id', sourceId)
        .single();

      if (sourceCheckError || !sourceCheck) {
        console.log('🔄 [PODCAST-JOB] Source not found in cloud, creating ephemeral source for local storage mode');

        // Create placeholder source for local storage podcast processing
        const { data: placeholderSource, error: createError } = await supabase
          .from('sources')
          .insert({
            id: sourceId,
            user_id: userId,
            title: title,
            type: 'local_podcast_placeholder', // Proper source type
            created_at: new Date().toISOString()
          })
          .select()
          .single();

        if (createError) {
          console.error('❌ [PODCAST-JOB] Failed to create placeholder source:', createError);
          return { error: `Failed to create placeholder source: ${createError.message}` };
        }

        console.log('✅ [PODCAST-JOB] Created placeholder source:', placeholderSource);
      } else {
        console.log('✅ [PODCAST-JOB] Source found:', sourceCheck);
      }

      // Create podcast record
      const { data: podcast, error: podcastError } = await supabase
        .from('podcasts')
        .insert({
          user_id: userId,
          source_id: sourceId,
          title,
          outline_data: outlineData,
          status: 'pending'
        })
        .select()
        .single();

      if (podcastError) {
        console.error('Failed to create podcast record:', podcastError);
        return { error: 'Failed to create podcast record' };
      }

      // Start podcast processing asynchronously (fire and forget)
      fetchWithAuth(`${EDGE_FUNCTIONS_URL}/process-podcast-jobs`, {
        method: 'POST',
        body: JSON.stringify({
          podcastId: podcast.id,
          step: 'start'
        }),
      }).then(async (processResult) => {
        if (!processResult.ok) {
          const errorText = await processResult.text();
          // Ignore "already processing" errors - podcast is running successfully
          try {
            const errorData = JSON.parse(errorText);
            if (errorData.error?.includes('cannot start processing') ||
                errorData.status === 'script_generating' ||
                errorData.status === 'script_complete') {
              console.log('✅ Podcast already processing, skipping start trigger');
              return;
            }
          } catch {
            // Not JSON, log the error
          }
          console.error('Failed to start podcast processing:', errorText);
        } else {
          console.log('✅ Podcast processing started successfully');
        }
      }).catch((error) => {
        console.error('Error triggering podcast processing:', error);
      });

      // Return immediately - don't wait for processing to start
      return {
        podcastId: podcast.id,
        status: 'pending', // Will be updated via polling
        sourceId: sourceId // Pass sourceId for cleanup tracking
      };
    } catch (error) {
      console.error('Failed to create podcast job:', error);
      return { error: 'Failed to create podcast job' };
    }
  },

  async getPodcastStatus(
    podcastId: string,
    sourceId?: string // Optional sourceId for cleanup
  ): Promise<ApiResponse<{
    status: 'pending' | 'script_ready' | 'completed' | 'failed';
    audio_url?: string;
    duration_seconds?: number;
    progress?: string;
  }>> {
    try {
      const { data: podcast, error } = await supabase
        .from('podcasts')
        .select('status, audio_url, duration_seconds, source_id')
        .eq('id', podcastId)
        .single();

      if (error) {
        console.error('Failed to get podcast status:', error);
        return { error: 'Failed to get podcast status' };
      }

      // Map status to progress messages
      const progressMap = {
        'pending': 'Waiting to start...',
        'script_generating': 'Generating podcast script...',
        'script_complete': 'Script ready, starting audio generation...',
        'audio_generating': 'Creating audio from script...',
        'complete': 'Podcast completed!',
        'failed_script': 'Script generation failed',
        'failed_audio': 'Audio generation failed',
        'failed_timeout': 'Processing timed out'
      };

      const result = {
        status: podcast.status,
        audio_url: podcast.audio_url,
        duration_seconds: podcast.duration_seconds,
        progress: progressMap[podcast.status] || 'Unknown status'
      };

      // Trigger cleanup for placeholder sources when podcast is complete or failed
      const finalStatuses = ['complete', 'failed_script', 'failed_audio', 'failed_timeout'];
      const cleanupSourceId = sourceId || podcast.source_id;

      if (cleanupSourceId && podcast.status && finalStatuses.includes(podcast.status)) {
        console.log(`🧹 [CLEANUP] Podcast ${podcast.status}, checking source ${cleanupSourceId}`);
        // Run cleanup check in background (fire and forget)
        cleanupPlaceholderSource(cleanupSourceId).catch(error => {
          console.error('Background cleanup check failed:', error);
        });
      }

      return result;
    } catch (error) {
      console.error('Failed to get podcast status:', error);
      return { error: 'Failed to get podcast status' };
    }
  },

  async getActivePodcastForSource(
    sourceId: string
  ): Promise<ApiResponse<{ podcastId: string; status: string } | null>> {
    try {
      const { data: podcast, error } = await supabase
        .from('podcasts')
        .select('id, status')
        .eq('source_id', sourceId)
        .in('status', ['pending', 'script_generating', 'script_complete', 'audio_generating'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (error) {
        console.error('Failed to get active podcast:', error);
        return { error: 'Failed to get active podcast' };
      }

      if (!podcast) {
        return null;
      }

      return {
        podcastId: podcast.id,
        status: podcast.status
      };
    } catch (error) {
      console.error('Failed to get active podcast:', error);
      return { error: 'Failed to get active podcast' };
    }
  },

  async pollPodcastStatus(
    podcastId: string,
    onUpdate: (status: string, progress?: string) => void,
    maxAttempts: number = 60, // 5 minutes with 5-second intervals
    sourceId?: string // Optional sourceId for cleanup
  ): Promise<ApiResponse<{ audio_url?: string; duration_seconds?: number }>> {
    let attempts = 0;

    while (attempts < maxAttempts) {
      const result = await this.getPodcastStatus(podcastId, sourceId);

      if (isApiError(result)) {
        return result;
      }

      onUpdate(result.status, result.progress);

      // Check for completion
      if (result.status === 'complete') {
        return {
          audio_url: result.audio_url,
          duration_seconds: result.duration_seconds
        };
      }

      // Check for any failure state
      if (result.status.startsWith('failed_')) {
        return { error: 'An error occurred, please try again later' };
      }

      // Wait 5 seconds before next check
      await new Promise(resolve => setTimeout(resolve, 5000));
      attempts++;
    }

    return { error: 'Podcast generation timed out' };
  },

  // Content Compression
  async compressContent(content: string): Promise<ApiResponse<{
    compressed: string;
    wasTruncated?: boolean;
    stats: {
      originalLength: number;
      processedLength?: number;
      compressedLength: number;
      compressionRatio: string;
      tokensSaved: number;
      truncatedAt?: number;
    };
  }>> {
    const MAX_ATTEMPTS = 3;
    const RETRY_DELAY_MS = 1000; // 1 second between retries

    for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
      try {
        console.log(`📦 [COMPRESS] Attempt ${attempt}/${MAX_ATTEMPTS}: Sending content for compression...`);

        // Get userId from current session for cost tracking
        const { data: { user } } = await supabase.auth.getUser();
        const userId = user?.id;

        const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/compress-content`, {
          method: 'POST',
          body: JSON.stringify({ content, userId }),
        });

        if (!response.ok) {
          const errorText = await response.text();
          console.error(`❌ [COMPRESS] Attempt ${attempt}/${MAX_ATTEMPTS} API error:`, errorText);

          // If this is the last attempt, return error
          if (attempt === MAX_ATTEMPTS) {
            return { error: 'Failed to compress content after multiple attempts' };
          }

          // Wait before retrying
          console.log(`⏳ [COMPRESS] Waiting ${RETRY_DELAY_MS}ms before retry...`);
          await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
          continue;
        }

        const data = await response.json();
        console.log(`✅ [COMPRESS] Success on attempt ${attempt}/${MAX_ATTEMPTS}:`, data.stats);
        return data;
      } catch (error) {
        console.error(`❌ [COMPRESS] Attempt ${attempt}/${MAX_ATTEMPTS} error:`, error);

        // If this is the last attempt, return error
        if (attempt === MAX_ATTEMPTS) {
          return { error: 'Failed to compress content after multiple attempts' };
        }

        // Wait before retrying
        console.log(`⏳ [COMPRESS] Waiting ${RETRY_DELAY_MS}ms before retry...`);
        await new Promise(resolve => setTimeout(resolve, RETRY_DELAY_MS));
      }
    }

    // This should not be reached, but just in case
    return { error: 'Failed to compress content after multiple attempts' };
  },

  // Practice Generation
  async generatePractice(
    sourceId: string,
    flashcardCount: number = 15,
    quizCount: number = 10,
    content?: string,
    images?: ImageData[]
  ): Promise<ApiResponse<{
    flashcards: FlashcardsData;
    quiz: QuizData;
    flashcardsFile: string;
    quizFile: string;
  }>> {
    try {
      console.log('🎯 [PRACTICE] Generating practice materials...');

      // If content not provided and no images, fetch it (compressed version)
      let practiceContent = content;
      const hasImages = Array.isArray(images) && images.length > 0;
      if (!practiceContent && !hasImages) {
        const { storageService } = await import('./storage');
        practiceContent = await storageService.getContentForAI(sourceId);
      }

      const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/generate-practice`, {
        method: 'POST',
        body: JSON.stringify({
          content: practiceContent || '',
          sourceId,
          flashcardCount,
          quizCount,
          images
        }),
      });

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ [PRACTICE] API error:', errorText);

        // Try to parse error response to preserve error type (e.g., insufficient_credits)
        try {
          const errorData = JSON.parse(errorText);
          if (errorData.error) {
            return errorData; // Return the full error object with error type
          }
        } catch (e) {
          // If JSON parsing fails, fall through to generic error
        }

        return { error: 'Failed to generate practice materials' };
      }

      const data = await response.json();

      console.log('✅ [PRACTICE] Success:', {
        flashcards: data.flashcards?.total_count,
        quiz: data.quiz?.total_count
      });

      return data;
    } catch (error) {
      console.error('❌ [PRACTICE] Error:', error);
      return { error: 'Failed to generate practice materials' };
    }
  },

  // YouTube Transcription
  async transcribeYouTube(
    youtubeUrl: string,
    options?: {
      videoId?: string;
      lang?: string;
    }
  ): Promise<ApiResponse<{
    success: boolean;
    videoId: string;
    lang: string;
    text: string;
    chunks: Array<{ text: string; timestamp: [number, number] }>;
    availableLangs: string[];
  }>> {
    try {
      console.log('🎥 [YOUTUBE] Transcribing YouTube video:', youtubeUrl);

      // Get userId from current session for cost tracking
      const { data: { user } } = await supabase.auth.getUser();
      const userId = user?.id;

      const requestBody = {
        youtubeUrl,
        videoId: options?.videoId,
        lang: options?.lang || 'en',
        userId
      };

      console.log('📤 [YOUTUBE] Request URL:', `${EDGE_FUNCTIONS_URL}/youtube-transcribe`);
      console.log('📤 [YOUTUBE] Request body:', JSON.stringify(requestBody));

      const response = await fetchWithAuth(`${EDGE_FUNCTIONS_URL}/youtube-transcribe`, {
        method: 'POST',
        body: JSON.stringify(requestBody),
      });

      console.log('📥 [YOUTUBE] Response status:', response.status, response.statusText);

      if (!response.ok) {
        const errorText = await response.text();
        console.error('❌ [YOUTUBE] API error response:', errorText);
        return { error: 'Failed to transcribe YouTube video' };
      }

      const data = await response.json();

      console.log('✅ [YOUTUBE] Success:', {
        videoId: data.videoId,
        lang: data.lang,
        textLength: data.text?.length
      });

      return data;
    } catch (error) {
      console.error('❌ [YOUTUBE] Error:', error);
      return { error: 'Failed to transcribe YouTube video' };
    }
  },
};
