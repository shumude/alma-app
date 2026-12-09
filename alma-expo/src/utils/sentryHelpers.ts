import * as Sentry from '@sentry/react-native';

/**
 * Enhanced breadcrumb utility for tracking critical operations
 */

/**
 * Add breadcrumb for storage operations
 */
export function addStorageBreadcrumb(
  operation: 'read' | 'write' | 'delete',
  key: string,
  success: boolean,
  details?: Record<string, any>
) {
  Sentry.addBreadcrumb({
    category: 'storage',
    message: `${operation} ${key} - ${success ? 'success' : 'failed'}`,
    level: success ? 'info' : 'warning',
    data: {
      key,
      operation,
      ...details,
    },
  });
}

/**
 * Add breadcrumb for navigation events
 */
export function addNavigationBreadcrumb(
  screen: string,
  params?: Record<string, any>
) {
  Sentry.addBreadcrumb({
    category: 'navigation',
    message: `Navigate to ${screen}`,
    level: 'info',
    data: {
      screen,
      params,
    },
  });
}

/**
 * Add breadcrumb for user actions
 */
export function addUserActionBreadcrumb(
  action: string,
  details?: Record<string, any>
) {
  Sentry.addBreadcrumb({
    category: 'user',
    message: action,
    level: 'info',
    data: details,
  });
}

/**
 * Add breadcrumb for feature usage
 */
export function addFeatureUsageBreadcrumb(
  feature: string,
  context?: Record<string, any>
) {
  Sentry.addBreadcrumb({
    category: 'feature',
    message: `Using ${feature}`,
    level: 'info',
    data: {
      feature,
      ...context,
    },
  });
}

/**
 * Add breadcrumb for native module calls
 */
export function addNativeModuleBreadcrumb(
  module: string,
  method: string,
  params?: Record<string, any>,
  status?: 'start' | 'success' | 'error'
) {
  Sentry.addBreadcrumb({
    category: 'native',
    message: `${module}.${method} - ${status || 'start'}`,
    level: status === 'error' ? 'error' : 'info',
    data: {
      module,
      method,
      ...params,
    },
  });
}

/**
 * Add breadcrumb for data validation
 */
export function addValidationBreadcrumb(
  dataType: string,
  isValid: boolean,
  errors?: string[]
) {
  Sentry.addBreadcrumb({
    category: 'validation',
    message: `${dataType} validation - ${isValid ? 'valid' : 'invalid'}`,
    level: isValid ? 'info' : 'warning',
    data: {
      dataType,
      isValid,
      errors,
    },
  });
}

/**
 * Add breadcrumb for error recovery
 */
export function addErrorRecoveryBreadcrumb(
  error: string,
  recovery: string,
  success: boolean
) {
  Sentry.addBreadcrumb({
    category: 'error_recovery',
    message: `${error} → ${recovery} - ${success ? 'recovered' : 'failed'}`,
    level: success ? 'info' : 'error',
    data: {
      error,
      recovery,
      success,
    },
  });
}
