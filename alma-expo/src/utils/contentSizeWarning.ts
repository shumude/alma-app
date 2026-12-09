import { alertService } from '../services/alertService';

const MAX_CONTENT_LIMIT = 600000; // 600k chars (~150k tokens)

/**
 * Check if content will be truncated and show warning to user
 * Returns true if user confirms or content is within limit, false if user cancels
 */
export async function checkContentSizeAndWarn(contentLength: number): Promise<boolean> {
  // If content is within limit, no warning needed
  if (contentLength <= MAX_CONTENT_LIMIT) {
    return true;
  }

  // Content will be truncated - ask for confirmation
  console.log(`⚠️  Content is ${contentLength} chars, will be truncated to ${MAX_CONTENT_LIMIT}`);

  const userConfirmed = await alertService.confirm({
    title: 'Content Too Large',
    message: `This content is too large (${(contentLength / 1000).toFixed(0)}k characters). It will be automatically truncated to ${(MAX_CONTENT_LIMIT / 1000).toFixed(0)}k characters before processing.\n\nDo you want to continue?`,
    cancelText: 'Cancel',
    confirmText: 'Continue',
    icon: 'warning',
    iconColor: '#FFA726',
  });

  return userConfirmed;
}
