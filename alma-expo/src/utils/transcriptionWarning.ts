import { transcriptionSettings } from '../services/transcriptionSettings';

export interface TranscriptionWarningOptions {
  durationSeconds: number;
  onConfirm: () => void;
  onCancel?: () => void;
  threshold?: number; // Default 10 minutes
  showAlert?: (options: { onConfirm: () => void; onCancel: () => void }) => void;
}

/**
 * Shows a warning dialog for long audio files when using local transcription
 * Uses custom alert component if showAlert callback is provided
 * Universal utility for both Capture and Focus screens
 */
export const showLongTranscriptionWarning = async ({
  durationSeconds,
  onConfirm,
  onCancel,
  threshold = 600, // 10 minutes default
  showAlert
}: TranscriptionWarningOptions): Promise<void> => {
  console.log('🚨 [TranscriptionWarning] Checking if warning needed:', {
    durationSeconds,
    thresholdSeconds: threshold,
    durationMinutes: Math.ceil(durationSeconds / 60)
  });

  // Only show warning for long audio with local transcription
  if (durationSeconds <= threshold) {
    console.log('✅ [TranscriptionWarning] Duration under threshold, proceeding without warning');
    onConfirm();
    return;
  }

  const transcriptionConfig = await transcriptionSettings.loadSettings();
  console.log('📋 [TranscriptionWarning] Transcription mode:', transcriptionConfig.mode);

  if (transcriptionConfig.mode !== 'local') {
    console.log('☁️ [TranscriptionWarning] Using cloud transcription, proceeding without warning');
    onConfirm();
    return;
  }

  console.log('⚠️ [TranscriptionWarning] Showing long transcription warning');

  if (showAlert) {
    // Use custom alert component
    showAlert({
      onConfirm: () => {
        console.log('✅ [TranscriptionWarning] User confirmed long transcription, proceeding');
        onConfirm();
      },
      onCancel: () => {
        console.log('❌ [TranscriptionWarning] User cancelled long transcription');
        (onCancel || (() => {}))();
      }
    });
  }
};