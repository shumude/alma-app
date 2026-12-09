export type SyncStatus = 'pending' | 'syncing' | 'synced' | 'failed';

// Content-addressable storage types
export type ContentId = string; // Format: "abc123..." (64-char hex) or "abc123...xyz.ext" (with extension)

export interface ContentReference {
  contentId: ContentId;
  mimeType?: string;
  size?: number;
  createdAt?: string;
}

export interface Group {
  id: string;
  user_id: string;
  name: string;
  color?: string; // Optional color code (e.g., #FF5733)
  emoji?: string; // Optional emoji for visual display
  order_index: number; // Sort order for display
  is_pinned?: boolean; // Show in pill filters (vs in "+More")
  priority?: number; // Order among pinned groups
  created_at: string;
  updated_at: string;

  // Offline-first sync fields
  sync_status?: SyncStatus;
  retry_count?: number;
  last_sync_attempt?: string;
  sync_error?: string;
}

export interface Source {
  id: string;
  user_id: string;
  title: string;
  type: 'text' | 'url' | 'audio' | 'pdf' | 'video' | 'youtube' | 'photo';

  // Group organization
  group_id?: string; // Optional foreign key to Group

  // Content-addressable storage
  content_id?: ContentId; // Primary content (text/transcript)
  audio_content_id?: ContentId; // Audio content with extension (e.g., "abc123.wav")
  document_content_id?: ContentId; // Original document file (PDF, DOCX, TXT, etc.)
  document_mime_type?: string; // MIME type of the original document
  original_document_filename?: string; // Original filename of uploaded document (e.g., "Research Paper.pdf")
  photo_content_ids?: ContentId[]; // Array of up to 4 photo images (for 'photo' type sources)
  tts_audio?: string; // Text-to-speech generated audio

  // Transcript metadata
  is_transcript?: boolean; // True if this is a transcribed audio source
  original_audio_id?: string; // ID of the original audio source

  // Practice material storage paths
  flashcards_file?: string; // Path to flashcards JSON: {userId}/practice/{sourceId}/flashcards.json
  quiz_file?: string; // Path to quiz JSON: {userId}/practice/{sourceId}/quiz.json

  // Video metadata
  video_identifier?: string; // YouTube video ID for url sources
  original_url?: string; // Original URL for url sources
  webpage_title?: string; // Page title for url sources
  favicon_url?: string; // Favicon URL for url sources
  webclip_content_id?: string; // Content ID for webclip/screenshot for url sources

  is_ephemeral: boolean;
  created_at: string;
  last_opened_at: string;

  // Offline-first sync fields
  sync_status?: SyncStatus;
  retry_count?: number;
  last_sync_attempt?: string;
  sync_error?: string;

  // Content metadata
  content_size?: number;
  audio_size?: number;
  content_hash?: string; // For integrity checking
}

export interface SummaryNode {
  id: string;
  user_id: string;
  source_id: string;
  path: string;
  title?: string;        // New: Section title for bullet summaries
  text: string;          // Keep for backward compatibility
  bullets?: string[];    // New: Array of bullet points
  has_children: boolean;
  children?: SummaryNode[]; // New: Nested content for sub-bullets
  created_at: string;
}

export interface NotesSection {
  id: string;
  title: string;
  content: string; // Mixed text and LaTeX (e.g., "The formula is $E=mc^2$")
}

export interface QA {
  id: string;
  user_id: string;
  source_id: string;
  scope: 'section' | 'doc';
  question: string;
  answer: string;
  citations_json: Citation[];
  created_at: string;
}

export interface Citation {
  path: string;
  excerpt?: string;
}

export interface UserProgress {
  id: string;
  user_id: string;
  source_id: string;
  last_pos: number;
  streak_days: number;
  xp: number;
  updated_at: string;
}

export interface PodcastPlan {
  id: string;
  user_id: string;
  source_id: string;
  title: string;
  duration_min: number;
  voice_style: 'neutral' | 'teacher' | 'storyteller';
  created_at: string;
  updated_at: string;
}

export interface PodcastSegment {
  id: string;
  user_id: string;
  plan_id: string;
  order: number;
  label: string;
  focus_paths: string[];
  exclude_keywords: string[];
  notes: string;
  locked: boolean;
  est_seconds: number;
  created_at: string;
}

// Practice Materials Types
export interface Flashcard {
  question: string;
  answer: string;
}

export interface QuizQuestion {
  question: string;
  options: string[]; // exactly 4 options
  correctAnswer: number; // 0-3 index
  explanation: string;
}

export interface FlashcardsData {
  sourceId: string;
  version: number;
  generated_at: string;
  total_count: number;
  items: Flashcard[];
}

export interface QuizData {
  sourceId: string;
  version: number;
  generated_at: string;
  total_count: number;
  title: string;
  questions: QuizQuestion[];
}

// YouTube Transcription Types
export interface YouTubeTranscriptChunk {
  text: string;
  timestamp: [number, number]; // [start, end] in seconds
}

export interface YouTubeTranscriptionData {
  success: boolean;
  videoId: string;
  lang: string;
  text: string; // Full transcript text
  chunks: YouTubeTranscriptChunk[]; // Timestamped chunks
  availableLangs: string[]; // Available languages for the video
}

export interface ApiError {
  error: string;
  errorData?: {
    error: string;
    message: string;
    used?: number;
    limit?: number;
  };
}

export type ApiResponse<T> = T | ApiError;

export function isApiError(response: any): response is ApiError {
  // Check if response is an object first to prevent "right operand of 'in' is not an object" crash
  if (!response || typeof response !== 'object') {
    return false;
  }
  return 'error' in response && response.error !== null && response.error !== undefined;
}