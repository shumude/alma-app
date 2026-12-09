export interface CompressionAlertOptions {
  showAlert: (message: string) => void;
  onConfirm: () => void;
}

export const CONTENT_PREPARATION_MESSAGE =
  'Brewing good stuff… first time takes a sec ☕';

export const COMPRESSION_ERROR_MESSAGE =
  'Error occurred, please try again later';

/**
 * Shows a friendly notice when initial content preparation begins.
 * Used to set expectations before the first transcription or content load completes.
 */
export const showCompressionAlert = ({
  showAlert,
  onConfirm,
}: CompressionAlertOptions): void => {
  console.log('🔔 [ContentPreparation] Showing initial run notice');

  // Show the alert
  showAlert(CONTENT_PREPARATION_MESSAGE);

  // Continue with the operation
  onConfirm();
};

/**
 * Shows an error alert when compression fails after all retry attempts.
 * Global alert that appears regardless of which feature triggered the compression.
 */
export const showCompressionErrorAlert = (showAlert: (message: string) => void): void => {
  console.error('❌ [CompressionError] Showing error alert');
  showAlert(COMPRESSION_ERROR_MESSAGE);
};
