import { api } from './api';
import { isApiError } from '../types';

export interface YouTubeTranscriptChunk {
  text: string;
  timestamp: [number, number];
}

export interface YouTubeTranscriptionResult {
  success: boolean;
  videoId?: string;
  lang?: string;
  text?: string;
  chunks?: YouTubeTranscriptChunk[];
  availableLangs?: string[];
  error?: string;
}

class YouTubeTranscriptionService {
  /**
   * Transcribe a YouTube video by URL or video ID
   */
  async transcribe(
    youtubeUrl: string,
    options?: {
      videoId?: string;
      lang?: string;
    }
  ): Promise<YouTubeTranscriptionResult> {
    try {
      console.log('🎥 [YouTubeService] Starting transcription:', { youtubeUrl, options });

      const result = await api.transcribeYouTube(youtubeUrl, options);

      if (isApiError(result)) {
        console.error('❌ [YouTubeService] Transcription failed:', result.error);
        return {
          success: false,
          error: result.error
        };
      }

      console.log('✅ [YouTubeService] Transcription completed:', {
        videoId: result.videoId,
        lang: result.lang,
        textLength: result.text?.length,
        chunksCount: result.chunks?.length
      });

      return {
        success: true,
        videoId: result.videoId,
        lang: result.lang,
        text: result.text,
        chunks: result.chunks,
        availableLangs: result.availableLangs
      };
    } catch (error) {
      console.error('❌ [YouTubeService] Error:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to transcribe YouTube video'
      };
    }
  }

  /**
   * Extract video ID from various YouTube URL formats
   */
  extractVideoId(url: string): string | null {
    try {
      const urlObj = new URL(url);

      // Handle youtu.be format
      if (urlObj.hostname === 'youtu.be') {
        return urlObj.pathname.slice(1);
      }

      // Handle youtube.com format
      if (urlObj.hostname.includes('youtube.com')) {
        return urlObj.searchParams.get('v');
      }

      return null;
    } catch {
      // If URL parsing fails, try regex as fallback
      const match = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/)([^&\s]+)/);
      return match ? match[1] : null;
    }
  }

  /**
   * Validate if a string is a valid YouTube URL or video ID
   */
  isValidYouTubeUrl(url: string): boolean {
    if (!url) return false;

    // Check if it's a valid video ID (11 characters)
    if (/^[a-zA-Z0-9_-]{11}$/.test(url)) {
      return true;
    }

    // Check if it's a valid YouTube URL
    try {
      const urlObj = new URL(url);
      if (urlObj.hostname === 'youtu.be' && urlObj.pathname.length > 1) {
        return true;
      }
      if (urlObj.hostname.includes('youtube.com') && urlObj.searchParams.has('v')) {
        return true;
      }
    } catch {
      return false;
    }

    return false;
  }

  /**
   * Format transcript chunks into a readable text with timestamps
   */
  formatTranscriptWithTimestamps(chunks: YouTubeTranscriptChunk[]): string {
    return chunks.map(chunk => {
      const startTime = this.formatTimestamp(chunk.timestamp[0]);
      const endTime = this.formatTimestamp(chunk.timestamp[1]);
      return `[${startTime} - ${endTime}] ${chunk.text}`;
    }).join('\n');
  }

  /**
   * Format seconds to MM:SS or HH:MM:SS
   */
  private formatTimestamp(seconds: number): string {
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const secs = Math.floor(seconds % 60);

    if (hours > 0) {
      return `${hours}:${minutes.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
    }
    return `${minutes}:${secs.toString().padStart(2, '0')}`;
  }

  /**
   * Get plain text transcript without timestamps
   */
  getPlainText(result: YouTubeTranscriptionResult): string {
    return result.text || '';
  }

  /**
   * Search for a keyword in transcript chunks
   */
  searchInTranscript(
    chunks: YouTubeTranscriptChunk[],
    keyword: string
  ): Array<YouTubeTranscriptChunk & { index: number }> {
    const lowerKeyword = keyword.toLowerCase();
    return chunks
      .map((chunk, index) => ({ ...chunk, index }))
      .filter(chunk => chunk.text.toLowerCase().includes(lowerKeyword));
  }
}

export const youtubeTranscriptionService = new YouTubeTranscriptionService();
