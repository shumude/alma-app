import NetInfo from '@react-native-community/netinfo';
import { networkSettings, UploadPolicy } from '../services/networkSettings';

const FILE_SIZE_THRESHOLD = 5 * 1024 * 1024; // 5MB

export type UploadAction = 'proceed' | 'wait-for-wifi' | 'show-prompt';

/**
 * Determines what action to take for a given upload
 * Returns:
 * - 'proceed': Upload immediately
 * - 'wait-for-wifi': Queue upload until WiFi available
 * - 'show-prompt': Show one-time policy selection prompt
 */
export async function getUploadAction(fileSize: number): Promise<UploadAction> {
  try {
    // Load settings
    await networkSettings.loadSettings();

    // Get network state
    const state = await NetInfo.fetch();
    const isCellular = state.type === 'cellular';

    // If not on cellular, always proceed
    if (!isCellular) {
      console.log(`📡 Network type: ${state.type} (not cellular)`);
      return 'proceed';
    }

    // We're on cellular, check policy
    const policy = networkSettings.getUploadPolicy();
    const hasAsked = networkSettings.hasAskedUploadPolicy();

    console.log(`📡 Cellular network detected. File size: ${(fileSize / 1024 / 1024).toFixed(1)}MB, Policy: ${policy}, HasAsked: ${hasAsked}`);

    if (policy === 'cellular-allowed') {
      return 'proceed';
    } else if (policy === 'wifi-only') {
      // Only wait for WiFi on large files
      if (fileSize > FILE_SIZE_THRESHOLD) {
        return 'wait-for-wifi';
      } else {
        // Small file, proceed anyway
        return 'proceed';
      }
    } else if (policy === 'ask-me') {
      // Only show prompt for large files when policy is 'ask-me'
      if (fileSize > FILE_SIZE_THRESHOLD) {
        return 'show-prompt';
      } else {
        // Small file, proceed without asking
        return 'proceed';
      }
    }

    return 'proceed'; // Fallback
  } catch (error) {
    console.warn('Failed to check upload policy:', error);
    return 'proceed'; // Default to proceeding if check fails
  }
}

/**
 * Get human-readable network type
 */
export async function getNetworkTypeLabel(): Promise<string> {
  try {
    const state = await NetInfo.fetch();
    switch (state.type) {
      case 'wifi':
        return 'WiFi';
      case 'cellular':
        return 'Cellular';
      case 'ethernet':
        return 'Ethernet';
      case 'none':
        return 'No Connection';
      default:
        return 'Unknown';
    }
  } catch (error) {
    return 'Unknown';
  }
}

/**
 * Estimate upload time in seconds (conservative estimate: 1 MB/s on cellular)
 */
export function estimateUploadTime(fileSizeInBytes: number): number {
  const cellularSpeedMBps = 1;
  const fileSizeInMB = fileSizeInBytes / 1024 / 1024;
  return Math.ceil(fileSizeInMB / cellularSpeedMBps);
}

/**
 * Save user's upload policy decision
 */
export async function saveUploadPolicy(policy: UploadPolicy): Promise<void> {
  await networkSettings.setUploadPolicy(policy);
}

/**
 * Check if currently on WiFi
 */
export async function isOnWiFi(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return state.type === 'wifi' || state.type === 'ethernet';
  } catch (error) {
    return false;
  }
}
