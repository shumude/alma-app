import NetInfo from '@react-native-community/netinfo';
import { networkSettings } from '../services/networkSettings';

const FILE_SIZE_THRESHOLD = 5 * 1024 * 1024; // 5MB

/**
 * Check if a cellular network upload warning should be shown
 * Returns true if:
 * - Warnings are enabled in settings
 * - User is on cellular network (not WiFi/Ethernet)
 * - File size exceeds 5MB
 */
export async function shouldShowUploadWarning(fileSize: number): Promise<boolean> {
  try {
    // Check if warnings are enabled
    await networkSettings.loadSettings();
    if (!networkSettings.isWarnOnCellularUploadEnabled()) {
      console.log('📡 Network warnings are disabled in settings');
      return false;
    }

    // Check if file exceeds threshold
    if (fileSize <= FILE_SIZE_THRESHOLD) {
      console.log(`📡 File size ${(fileSize / 1024 / 1024).toFixed(1)}MB is below threshold`);
      return false;
    }

    // Check network type
    const state = await NetInfo.fetch();
    const isCellular = state.type === 'cellular';

    if (isCellular) {
      console.log(`📡 Cellular network detected, file size ${(fileSize / 1024 / 1024).toFixed(1)}MB exceeds threshold`);
      return true;
    }

    console.log(`📡 Network type: ${state.type} (not cellular, no warning needed)`);
    return false;
  } catch (error) {
    console.warn('Failed to check network warning status:', error);
    // Default to not showing warning if check fails
    return false;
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
 * Get estimated upload time in seconds
 */
export function estimateUploadTime(fileSizeInBytes: number): number {
  // Estimate: 1 MB per second on cellular (conservative estimate)
  const cellularSpeedMBps = 1;
  const fileSizeInMB = fileSizeInBytes / 1024 / 1024;
  return Math.ceil(fileSizeInMB / cellularSpeedMBps);
}
