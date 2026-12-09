import { Platform } from 'react-native';

/**
 * Get the current iOS version
 */
export function getIOSVersion(): number | null {
  if (Platform.OS !== 'ios') {
    return null;
  }

  const versionString = Platform.Version;
  if (typeof versionString === 'number') {
    return versionString;
  }

  // Fallback (should rarely happen)
  return null;
}

/**
 * Check if running on iOS 26 or higher (supports LiquidGlass)
 */
export function isIOS26OrHigher(): boolean {
  const version = getIOSVersion();
  return version !== null && version >= 26;
}

/**
 * Check if running on iOS lower than 26
 */
export function isIOSLowerThan26(): boolean {
  const version = getIOSVersion();
  return version !== null && version < 26;
}
