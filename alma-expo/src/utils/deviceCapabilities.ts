import { Platform } from 'react-native';

const IOS_VERSION = Platform.OS === 'ios' ? parseInt(Platform.Version, 10) : 0;

console.log('[LIQUID_GLASS_DEBUG] Platform.OS:', Platform.OS);
console.log('[LIQUID_GLASS_DEBUG] Platform.Version:', Platform.Version);
console.log('[LIQUID_GLASS_DEBUG] IOS_VERSION:', IOS_VERSION);
console.log('[LIQUID_GLASS_DEBUG] LIQUID_GLASS_AVAILABLE:', Platform.OS === 'ios' && IOS_VERSION >= 26);

export const LIQUID_GLASS_AVAILABLE = Platform.OS === 'ios' && IOS_VERSION >= 26;
