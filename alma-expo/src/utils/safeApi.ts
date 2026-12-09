import * as Sentry from '@sentry/react-native';

/**
 * Safe wrapper for API calls with automatic error handling and fallback
 */
export async function safeApiCall<T>(
  apiCall: () => Promise<T>,
  fallback: T,
  operationName?: string
): Promise<T> {
  try {
    const result = await apiCall();
    
    // Check for null/undefined responses
    if (result === null || result === undefined) {
      const message = `API returned null/undefined${operationName ? ` for ${operationName}` : ''}`;
      console.warn(`⚠️ [SafeAPI] ${message}`);
      
      Sentry.captureMessage(message, {
        level: 'warning',
        tags: { api_operation: operationName || 'unknown' },
      });
      
      return fallback;
    }
    
    return result;
  } catch (error: any) {
    const message = `API call failed${operationName ? ` for ${operationName}` : ''}`;
    console.error(`❌ [SafeAPI] ${message}:`, error);
    
    Sentry.captureException(error, {
      tags: { 
        api_operation: operationName || 'unknown',
        error_type: 'api_call',
      },
      extra: {
        error_message: error.message,
        error_stack: error.stack,
      },
    });
    
    return fallback;
  }
}

/**
 * Retry an API call with exponential backoff
 */
export async function retryApiCall<T>(
  apiCall: () => Promise<T>,
  maxRetries: number = 3,
  operationName?: string
): Promise<T | null> {
  let lastError: Error | null = null;
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      console.log(`🔄 [SafeAPI] Attempt ${attempt}/${maxRetries}${operationName ? ` for ${operationName}` : ''}`);
      const result = await apiCall();
      
      if (result !== null && result !== undefined) {
        console.log(`✅ [SafeAPI] Success on attempt ${attempt}`);
        return result;
      }
    } catch (error: any) {
      lastError = error;
      console.warn(`⚠️ [SafeAPI] Attempt ${attempt} failed:`, error.message);
      
      // Wait before retrying (exponential backoff: 1s, 2s, 4s)
      if (attempt < maxRetries) {
        const delay = Math.pow(2, attempt - 1) * 1000;
        console.log(`⏳ [SafeAPI] Waiting ${delay}ms before retry...`);
        await new Promise(resolve => setTimeout(resolve, delay));
      }
    }
  }
  
  // All retries failed
  console.error(`❌ [SafeAPI] All ${maxRetries} attempts failed${operationName ? ` for ${operationName}` : ''}`);
  
  if (lastError) {
    Sentry.captureException(lastError, {
      tags: { 
        api_operation: operationName || 'unknown',
        error_type: 'api_retry_exhausted',
      },
      extra: {
        max_retries: maxRetries,
      },
    });
  }
  
  return null;
}

/**
 * Add breadcrumb for API operations
 */
export function addApiCallBreadcrumb(
  operation: string,
  params?: Record<string, any>,
  status?: 'start' | 'success' | 'error'
) {
  Sentry.addBreadcrumb({
    category: 'api',
    message: `${operation} - ${status || 'start'}`,
    level: status === 'error' ? 'error' : 'info',
    data: params,
  });
}
