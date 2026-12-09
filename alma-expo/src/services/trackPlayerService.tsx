import React, { createContext, useContext, useState, useCallback, useEffect, useMemo, useRef } from 'react';
import TrackPlayer, {
  State,
  usePlaybackState,
  useProgress,
  useActiveTrack,
  Track,
  Event,
} from 'react-native-track-player';
import { setupTrackPlayer } from './trackPlayerSetup';

export interface PlaybackState {
  isLoading: boolean;
  isPlaying: boolean;
  isPaused: boolean;
  isBuffering: boolean;
  isLoaded: boolean;
  hasError: boolean;
  error?: string;
  position: number;
  duration: number;
  volume: number;
  uri: string | null;
  didJustFinish: boolean;
}

export interface TrackMetadata {
  title?: string;
  artist?: string;
  album?: string;
  artwork?: string;
}

interface AudioPlayerContextType {
  state: PlaybackState;
  loadAudio: (uri: string, metadata?: TrackMetadata) => Promise<void>;
  play: () => Promise<void>;
  pause: () => Promise<void>;
  stop: () => Promise<void>;
  togglePlayback: () => Promise<void>;
  seekTo: (position: number) => Promise<void>;
  setVolume: (volume: number) => Promise<void>;
  replaceAudio: (uri: string, metadata?: TrackMetadata) => Promise<void>;
  cleanup: () => Promise<void>;
  getCurrentUri: () => string | null;
}

const AudioPlayerContext = createContext<AudioPlayerContextType | null>(null);

// AudioPlayerProvider Component using Track Player
export function AudioPlayerProvider({ children }: { children: React.ReactNode }) {
  const [currentUri, setCurrentUri] = useState<string | null>(null);
  const [isLoaded, setIsLoaded] = useState(false);
  const [hasError, setHasError] = useState(false);
  const [error, setError] = useState<string | undefined>(undefined);
  const [didJustFinish, setDidJustFinish] = useState(false);
  const [isSetup, setIsSetup] = useState(false);
  const isSetupRef = useRef(false);

  // Track Player hooks
  const playbackState = usePlaybackState();
  const progress = useProgress(1000); // Update every second
  const activeTrack = useActiveTrack();

  // Initialize Track Player on mount
  useEffect(() => {
    let mounted = true;

    const initializePlayer = async () => {
      try {
        await setupTrackPlayer();
        if (mounted) {
          isSetupRef.current = true;
          setIsSetup(true);
          console.log('🎵 [TRACK PLAYER SERVICE] Initialized successfully');
        }
      } catch (err) {
        console.error('❌ [TRACK PLAYER SERVICE] Failed to initialize:', err);
        if (mounted) {
          setHasError(true);
          setError('Failed to initialize audio player');
        }
      }
    };

    initializePlayer();

    return () => {
      mounted = false;
    };
  }, []);

  // Listen for remote jump events from lock screen / control center
  useEffect(() => {
    const forwardSub = TrackPlayer.addEventListener(
      Event.RemoteJumpForward,
      async () => {
        try {
          const position = await TrackPlayer.getPosition();
          const duration = await TrackPlayer.getDuration();
          const newPos = Math.min(position + 15, duration);
          await TrackPlayer.seekTo(newPos);
          console.log('⏩ [REMOTE] Jumped forward 15s');
        } catch (error) {
          console.error('❌ [REMOTE] Jump forward error:', error);
        }
      }
    );

    const backwardSub = TrackPlayer.addEventListener(
      Event.RemoteJumpBackward,
      async () => {
        try {
          const position = await TrackPlayer.getPosition();
          const newPos = Math.max(position - 15, 0);
          await TrackPlayer.seekTo(newPos);
          console.log('⏪ [REMOTE] Jumped backward 15s');
        } catch (error) {
          console.error('❌ [REMOTE] Jump backward error:', error);
        }
      }
    );

    return () => {
      forwardSub.remove();
      backwardSub.remove();
    };
  }, []);

  // Map Track Player state to our PlaybackState interface
  const state = useMemo((): PlaybackState => {
    if (!isSetup) {
      return {
        isLoading: true,
        isPlaying: false,
        isPaused: false,
        isBuffering: false,
        isLoaded: false,
        hasError,
        error,
        position: 0,
        duration: 0,
        volume: 1.0,
        uri: currentUri,
        didJustFinish: false,
      };
    }

    const isPlaying = playbackState.state === State.Playing;
    const isPaused = playbackState.state === State.Paused;
    const isBuffering = playbackState.state === State.Buffering || playbackState.state === State.Loading;
    const isLoading = playbackState.state === State.Loading;

    // Ensure position doesn't exceed duration and handle edge cases
    const duration = progress.duration || 0;
    const position = duration > 0 ? Math.min(progress.position || 0, duration) : (progress.position || 0);

    // Detect when audio finishes
    const justFinished = duration > 0 && position >= duration && !isPlaying && !isPaused;
    if (justFinished && !didJustFinish) {
      setDidJustFinish(true);
      // Reset after a short delay
      setTimeout(() => setDidJustFinish(false), 1000);
    }

    const mappedState = {
      isLoading,
      isPlaying,
      isPaused,
      isBuffering,
      isLoaded: isLoaded && !!activeTrack,
      hasError,
      error,
      position,
      duration,
      volume: 1.0, // Track Player manages volume separately
      uri: currentUri,
      didJustFinish,
    };

    // Removed excessive state logging

    return mappedState;
  }, [playbackState.state, progress, activeTrack, currentUri, isLoaded, hasError, error, didJustFinish, isSetup]);

  // Load audio method
  const loadAudio = useCallback(async (uri: string, metadata?: TrackMetadata) => {
    try {
      // Wait for setup to complete (max 5 seconds)
      if (!isSetupRef.current) {
        console.log('⏳ [TRACK PLAYER] Waiting for initialization...');
        let attempts = 0;
        while (!isSetupRef.current && attempts < 50) {
          await new Promise(resolve => setTimeout(resolve, 100));
          attempts++;
        }

        if (!isSetupRef.current) {
          throw new Error('Track Player initialization timeout');
        }
      }

      // Log new audio load request
      const filename = uri.substring(uri.lastIndexOf('/') + 1).split('?')[0];
      console.log('🎵 [TRACK PLAYER] Loading new audio:', filename);

      setHasError(false);
      setError(undefined);
      setDidJustFinish(false);
      setIsLoaded(false); // Mark as unloaded until new audio is ready

      // Clear Now Playing metadata first to hide from lock screen
      try {
        await TrackPlayer.updateNowPlayingMetadata({});
      } catch (err) {
        console.warn('⚠️ [TRACK PLAYER] Error clearing metadata:', err);
      }

      // Stop any current playback and clear queue
      try {
        await TrackPlayer.stop();
      } catch (err) {
        console.warn('⚠️ [TRACK PLAYER] Error stopping playback:', err);
      }

      try {
        await TrackPlayer.reset();
        // Small delay to ensure reset completes fully before adding new track
        await new Promise(resolve => setTimeout(resolve, 100));
      } catch (err) {
        console.warn('⚠️ [TRACK PLAYER] Error resetting queue:', err);
      }

      // Create track object with full metadata for lock screen/control center
      const track: Track = {
        id: 'current-track',
        url: uri,
        title: metadata?.title || 'AI-Generated Podcast',
        artist: metadata?.artist || 'Alma',
        album: metadata?.album || 'Study Session',
        artwork: metadata?.artwork,
        duration: 0, // Will be set automatically when loaded
      };

      // Add track to queue
      await TrackPlayer.add(track);

      // Prepare the track (loads metadata including duration)
      await TrackPlayer.seekTo(0);

      setCurrentUri(uri);
      setIsLoaded(true);

      console.log('✅ [TRACK PLAYER] Audio loaded successfully (ready to play)');
    } catch (error) {
      console.error('❌ [TRACK PLAYER] Failed to load audio:', error);
      setHasError(true);
      setError(error instanceof Error ? error.message : 'Failed to load audio');
      setIsLoaded(false);
      throw error;
    }
  }, [isSetup]);

  // Play method
  const play = useCallback(async () => {
    try {
      if (!isSetup) {
        throw new Error('Track Player not initialized');
      }

      // Restore Now Playing metadata when playback starts
      const track = await TrackPlayer.getActiveTrack();
      if (track) {
        await TrackPlayer.updateNowPlayingMetadata({
          title: track.title,
          artist: track.artist,
          album: track.album,
          artwork: track.artwork,
        });
      }

      await TrackPlayer.play();
      console.log('▶️ [TRACK PLAYER] Audio playing and shown on lock screen');
    } catch (error) {
      console.error('❌ [TRACK PLAYER] Failed to play audio:', error);
      setHasError(true);
      setError(error instanceof Error ? error.message : 'Failed to play audio');
      throw error;
    }
  }, [isSetup]);

  // Pause method
  const pause = useCallback(async () => {
    try {
      if (!isSetup) {
        throw new Error('Track Player not initialized');
      }

      await TrackPlayer.pause();

      // Clear Now Playing metadata to hide from lock screen when paused
      await TrackPlayer.updateNowPlayingMetadata({
        title: '',
        artist: '',
        album: '',
      });

      console.log('⏸️ [TRACK PLAYER] Audio paused and removed from lock screen');
    } catch (error) {
      console.error('❌ [TRACK PLAYER] Failed to pause audio:', error);
      setHasError(true);
      setError(error instanceof Error ? error.message : 'Failed to pause audio');
      throw error;
    }
  }, [isSetup]);

  // Stop method
  const stop = useCallback(async () => {
    try {
      if (!isSetup) {
        throw new Error('Track Player not initialized');
      }

      await TrackPlayer.stop();
      await TrackPlayer.seekTo(0);

      // Clear Now Playing metadata to hide from lock screen when stopped
      await TrackPlayer.updateNowPlayingMetadata({
        title: '',
        artist: '',
        album: '',
      });

      console.log('⏹️ [TRACK PLAYER] Audio stopped and removed from lock screen');
    } catch (error) {
      console.error('❌ [TRACK PLAYER] Failed to stop audio:', error);
      setHasError(true);
      setError(error instanceof Error ? error.message : 'Failed to stop audio');
      throw error;
    }
  }, [isSetup]);

  // Toggle playback
  const togglePlayback = useCallback(async () => {
    try {
      if (state.isPlaying) {
        await pause();
      } else {
        await play();
      }
    } catch (error) {
      console.error('❌ [TRACK PLAYER] Failed to toggle playback:', error);
      throw error;
    }
  }, [state.isPlaying, play, pause]);

  // Seek to position
  const seekTo = useCallback(async (positionSeconds: number) => {
    try {
      if (!isSetup) {
        throw new Error('Track Player not initialized');
      }

      await TrackPlayer.seekTo(positionSeconds);
      console.log(`⏭️ [TRACK PLAYER] Seeked to ${positionSeconds}s`);
    } catch (error) {
      console.error('❌ [TRACK PLAYER] Failed to seek audio:', error);
      setHasError(true);
      setError(error instanceof Error ? error.message : 'Failed to seek audio');
      throw error;
    }
  }, [isSetup]);

  // Set volume
  const setVolume = useCallback(async (volume: number) => {
    try {
      if (!isSetup) {
        throw new Error('Track Player not initialized');
      }

      const clampedVolume = Math.max(0, Math.min(1, volume));
      await TrackPlayer.setVolume(clampedVolume);
      console.log(`🔊 [TRACK PLAYER] Volume set to ${clampedVolume}`);
    } catch (error) {
      console.error('❌ [TRACK PLAYER] Failed to set volume:', error);
      setHasError(true);
      setError(error instanceof Error ? error.message : 'Failed to set volume');
      throw error;
    }
  }, [isSetup]);

  // Replace audio (same as loadAudio)
  const replaceAudio = useCallback(async (uri: string, metadata?: TrackMetadata) => {
    await loadAudio(uri, metadata);
  }, [loadAudio]);

  // Cleanup
  const cleanup = useCallback(async () => {
    try {
      if (isSetup) {
        // First, clear Now Playing metadata to hide from lock screen
        try {
          await TrackPlayer.updateNowPlayingMetadata({});
        } catch (err) {
          console.warn('⚠️ [TRACK PLAYER] Could not clear metadata:', err);
        }

        // Then stop playback
        try {
          await TrackPlayer.stop();
        } catch (err) {
          console.warn('⚠️ [TRACK PLAYER] Could not stop:', err);
        }

        // Finally reset the queue
        try {
          await TrackPlayer.reset();
        } catch (err) {
          console.warn('⚠️ [TRACK PLAYER] Could not reset:', err);
        }

        // Give iOS a moment to process the metadata clear
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      setCurrentUri(null);
      setIsLoaded(false);
      setHasError(false);
      setError(undefined);
      setDidJustFinish(false);
      console.log('🧹 [TRACK PLAYER] Audio cleaned up and removed from lock screen');
    } catch (error) {
      console.error('❌ [TRACK PLAYER] Failed to cleanup audio:', error);
    }
  }, [isSetup]);

  // Get current URI
  const getCurrentUri = useCallback(() => {
    return currentUri;
  }, [currentUri]);

  const contextValue = useMemo(() => ({
    state,
    loadAudio,
    play,
    pause,
    stop,
    togglePlayback,
    seekTo,
    setVolume,
    replaceAudio,
    cleanup,
    getCurrentUri,
  }), [state, loadAudio, play, pause, stop, togglePlayback, seekTo, setVolume, replaceAudio, cleanup, getCurrentUri]);

  return (
    <AudioPlayerContext.Provider value={contextValue}>
      {children}
    </AudioPlayerContext.Provider>
  );
}

// Hook to use the Track Player context
export function useAudioPlayer(): AudioPlayerContextType {
  const context = useContext(AudioPlayerContext);
  if (!context) {
    throw new Error('useAudioPlayer must be used within AudioPlayerProvider');
  }
  return context;
}