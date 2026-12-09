import { NativeModules, Platform } from 'react-native';
import * as Sentry from '@sentry/react-native';

/**
 * Check if a native module is available
 * Logs warnings and sends to Sentry if module is missing
 */
export function isModuleAvailable(moduleName: string): boolean {
  const module = NativeModules[moduleName];
  const available = module !== null && module !== undefined;
  
  if (!available) {
    const message = `Native module "${moduleName}" not available on ${Platform.OS}`;
    console.warn(`⚠️ [NativeModules] ${message}`);
    
    // Send to Sentry for tracking
    Sentry.captureMessage(message, {
      level: 'warning',
      tags: {
        module: moduleName,
        platform: Platform.OS,
      },
    });
  } else {
    console.log(`✅ [NativeModules] ${moduleName} is available`);
  }
  
  return available;
}

/**
 * Safe wrapper for native module calls
 * Returns result or fallback value if module is unavailable
 */
export async function safeNativeCall<T>(
  moduleName: string,
  methodName: string,
  fallback: T,
  ...args: any[]
): Promise<T> {
  if (!isModuleAvailable(moduleName)) {
    console.warn(`⚠️ [NativeModules] Cannot call ${moduleName}.${methodName} - module unavailable`);
    return fallback;
  }

  try {
    const module = NativeModules[moduleName];
    const result = await module[methodName](...args);
    return result;
  } catch (error: any) {
    console.error(`❌ [NativeModules] Error calling ${moduleName}.${methodName}:`, error);
    Sentry.captureException(error, {
      tags: {
        module: moduleName,
        method: methodName,
      },
    });
    return fallback;
  }
}

/**
 * Check all required native modules on app startup
 */
export function checkRequiredModules(): {
  allAvailable: boolean;
  missing: string[];
  available: string[];
} {
  const requiredModules = [
    'PDFTextModule',
    'WhisperModule',
    'AppleFoundationModels',
  ];

  const missing: string[] = [];
  const available: string[] = [];

  requiredModules.forEach(moduleName => {
    if (isModuleAvailable(moduleName)) {
      available.push(moduleName);
    } else {
      missing.push(moduleName);
    }
  });

  const allAvailable = missing.length === 0;

  if (!allAvailable) {
    console.warn('⚠️ [NativeModules] Some required modules are missing:', missing);
  } else {
    console.log('✅ [NativeModules] All required modules available');
  }

  return { allAvailable, missing, available };
}
