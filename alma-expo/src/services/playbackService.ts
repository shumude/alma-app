import TrackPlayer, { Event } from 'react-native-track-player';

/**
 * Playback Service for react-native-track-player
 *
 * This service handles remote control events from:
 * - iOS Lock Screen / Control Center
 * - Android Notification Controls
 * - Bluetooth/CarPlay controls
 * - AirPods/Headphone controls
 */
export const PlaybackService = async function() {
  // Handle play/pause from lock screen
  TrackPlayer.addEventListener(Event.RemotePlay, () => {
    console.log('🎵 [PLAYBACK SERVICE] Remote Play');
    TrackPlayer.play();
  });

  TrackPlayer.addEventListener(Event.RemotePause, () => {
    console.log('⏸️ [PLAYBACK SERVICE] Remote Pause');
    TrackPlayer.pause();
  });

  TrackPlayer.addEventListener(Event.RemoteStop, () => {
    console.log('⏹️ [PLAYBACK SERVICE] Remote Stop');
    TrackPlayer.stop();
  });

  // Handle 15-second jumps from lock screen
  TrackPlayer.addEventListener(Event.RemoteJumpForward, async (event) => {
    console.log('⏩ [PLAYBACK SERVICE] Remote Jump Forward:', event);
    const position = await TrackPlayer.getPosition();
    const duration = await TrackPlayer.getDuration();
    const newPosition = Math.min(position + 15, duration);
    await TrackPlayer.seekTo(newPosition);
  });

  TrackPlayer.addEventListener(Event.RemoteJumpBackward, async (event) => {
    console.log('⏪ [PLAYBACK SERVICE] Remote Jump Backward:', event);
    const position = await TrackPlayer.getPosition();
    const newPosition = Math.max(position - 15, 0);
    await TrackPlayer.seekTo(newPosition);
  });

  // Handle seeking via scrubbing on lock screen
  TrackPlayer.addEventListener(Event.RemoteSeek, async (event) => {
    console.log('🔍 [PLAYBACK SERVICE] Remote Seek to:', event.position);
    await TrackPlayer.seekTo(event.position);
  });

  // Handle playback queue ended
  TrackPlayer.addEventListener(Event.PlaybackQueueEnded, () => {
    console.log('✅ [PLAYBACK SERVICE] Playback Queue Ended');
    TrackPlayer.seekTo(0);
  });
};
