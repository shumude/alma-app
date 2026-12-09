import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Sentry from '@sentry/react-native';

/**
 * Safe AsyncStorage get with validation and fallback
 */
export async function safeGetItem<T>(
  key: string,
  validator: (data: any) => data is T,
  fallback: T
): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    
    if (!raw) {
      console.log(`📦 [SafeStorage] No data found for key: ${key}`);
      return fallback;
    }
    
    const parsed = JSON.parse(raw);
    
    if (validator(parsed)) {
      console.log(`✅ [SafeStorage] Valid data loaded for key: ${key}`);
      return parsed;
    }
    
    console.warn(`⚠️ [SafeStorage] Invalid data structure for key: ${key}`);
    Sentry.captureMessage(`Invalid storage data for key: ${key}`, {
      level: 'warning',
      extra: { data: parsed },
    });
    
    return fallback;
  } catch (error: any) {
    console.error(`❌ [SafeStorage] Error reading key: ${key}`, error);
    Sentry.captureException(error, {
      tags: { storage_key: key },
    });
    return fallback;
  }
}

/**
 * Safe AsyncStorage set with error handling
 */
export async function safeSetItem<T>(
  key: string,
  value: T
): Promise<boolean> {
  try {
    const serialized = JSON.stringify(value);
    await AsyncStorage.setItem(key, serialized);
    console.log(`✅ [SafeStorage] Data saved for key: ${key}`);
    return true;
  } catch (error: any) {
    console.error(`❌ [SafeStorage] Error saving key: ${key}`, error);
    Sentry.captureException(error, {
      tags: { storage_key: key },
    });
    return false;
  }
}

/**
 * Safe AsyncStorage remove with error handling
 */
export async function safeRemoveItem(key: string): Promise<boolean> {
  try {
    await AsyncStorage.removeItem(key);
    console.log(`✅ [SafeStorage] Data removed for key: ${key}`);
    return true;
  } catch (error: any) {
    console.error(`❌ [SafeStorage] Error removing key: ${key}`, error);
    Sentry.captureException(error, {
      tags: { storage_key: key },
    });
    return false;
  }
}

/**
 * Validate array of items with type guard
 */
export function validateArray<T>(
  arr: any,
  validator: (item: any) => item is T
): T[] {
  if (!Array.isArray(arr)) {
    console.warn('⚠️ [SafeStorage] Expected array, got:', typeof arr);
    return [];
  }
  
  const validItems = arr.filter(validator);
  const invalidCount = arr.length - validItems.length;
  
  if (invalidCount > 0) {
    console.warn(`⚠️ [SafeStorage] Filtered out ${invalidCount} invalid items from array`);
    Sentry.addBreadcrumb({
      category: 'storage',
      message: `Filtered ${invalidCount} invalid items`,
      level: 'warning',
    });
  }
  
  return validItems;
}

/**
 * Clear corrupted data for a key
 */
export async function clearCorruptedData(key: string): Promise<void> {
  console.log(`🧹 [SafeStorage] Clearing corrupted data for key: ${key}`);
  await safeRemoveItem(key);
  
  Sentry.captureMessage(`Cleared corrupted storage data: ${key}`, {
    level: 'info',
  });
}
