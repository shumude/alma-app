import TrackPlayer, {
  Capability,
  RepeatMode,
  AppKilledPlaybackBehavior,
} from 'react-native-track-player';

export const setupTrackPlayer = async () => {
  try {
    console.log('🎵 [TRACK PLAYER] Setting up Track Player...');

    await TrackPlayer.setupPlayer({
      autoHandleInterruptions: true,
    });

    await TrackPlayer.updateOptions({
      android: {
        appKilledPlaybackBehavior: AppKilledPlaybackBehavior.StopPlaybackAndRemoveNotification,
      },
      capabilities: [
        Capability.Play,
        Capability.Pause,
        Capability.Stop,
        Capability.SeekTo,
        Capability.JumpForward,
        Capability.JumpBackward,
      ],
      compactCapabilities: [
        Capability.Play,
        Capability.Pause,
        Capability.JumpForward,
        Capability.JumpBackward,
      ],
      forwardJumpInterval: 15,  // 15 second jumps
      backwardJumpInterval: 15, // 15 second jumps
      progressUpdateEventInterval: 0.25, // Update every 250ms for better duration detection
    });

    await TrackPlayer.setRepeatMode(RepeatMode.Off);

    console.log('✅ [TRACK PLAYER] Setup completed');
    return true;
  } catch (error) {
    console.error('❌ [TRACK PLAYER] Setup failed:', error);
    throw error;
  }
};

// Custom hook to ensure TrackPlayer is setup
import { useEffect, useState } from 'react';

export const useSetupPlayer = () => {
  const [isPlayerReady, setIsPlayerReady] = useState(false);

  useEffect(() => {
    let mounted = true;

    const initializePlayer = async () => {
      try {
        await setupTrackPlayer();
        if (mounted) {
          setIsPlayerReady(true);
        }
      } catch (error) {
        console.error('Failed to setup player:', error);
        if (mounted) {
          setIsPlayerReady(false);
        }
      }
    };

    initializePlayer();

    return () => {
      mounted = false;
    };
  }, []);

  return isPlayerReady;
};