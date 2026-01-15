/**
 * FAL API Timeout Wrapper
 *
 * MED-3: Wraps FAL API calls with configurable timeout to prevent hanging requests.
 * FAL subscription calls can sometimes hang indefinitely - this ensures we fail fast.
 */

import { API_SETTINGS } from "../config";

/**
 * Wrap a FAL API call with a timeout
 *
 * @param {Promise} falPromise - The FAL API promise (from fal.subscribe)
 * @param {Object} options - Options
 * @param {number} options.timeout - Timeout in milliseconds (default: 30000)
 * @param {string} options.operation - Description of operation for error messages
 * @returns {Promise} Resolves with FAL result or rejects with timeout error
 */
export async function withTimeout(falPromise, options = {}) {
  const {
    timeout = API_SETTINGS.FAL_TIMEOUT_MS,
    operation = "FAL API call",
  } = options;

  let timeoutId;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`${operation} timed out after ${timeout}ms`));
    }, timeout);
  });

  try {
    const result = await Promise.race([falPromise, timeoutPromise]);
    clearTimeout(timeoutId);
    return result;
  } catch (error) {
    clearTimeout(timeoutId);
    throw error;
  }
}

/**
 * Create a FAL subscription with timeout
 *
 * @param {Object} fal - FAL client instance
 * @param {string} model - FAL model endpoint
 * @param {Object} params - Parameters for fal.subscribe
 * @param {Object} timeoutOptions - Timeout options
 * @returns {Promise} FAL result
 */
export async function subscribeWithTimeout(fal, model, params, timeoutOptions = {}) {
  const operation = timeoutOptions.operation || `FAL ${model}`;
  const timeout = timeoutOptions.timeout || API_SETTINGS.FAL_TIMEOUT_MS;

  console.log(`[FAL] Starting ${operation} (timeout: ${timeout}ms)...`);

  const startTime = Date.now();

  try {
    const result = await withTimeout(
      fal.subscribe(model, params),
      { timeout, operation }
    );

    const duration = Date.now() - startTime;
    console.log(`[FAL] ${operation} completed in ${duration}ms`);

    return result;
  } catch (error) {
    const duration = Date.now() - startTime;

    if (error.message.includes("timed out")) {
      console.error(`[FAL] ${operation} timed out after ${duration}ms`);
    } else {
      console.error(`[FAL] ${operation} failed after ${duration}ms:`, error.message);
    }

    throw error;
  }
}

/**
 * Retry a FAL operation with exponential backoff
 *
 * @param {Function} operation - Async function that returns a promise
 * @param {Object} options - Retry options
 * @param {number} options.maxRetries - Maximum retry attempts (default: 2)
 * @param {number} options.baseDelay - Base delay between retries in ms (default: 1000)
 * @param {string} options.operationName - Name for logging
 * @returns {Promise} Result of successful operation
 */
export async function retryWithBackoff(operation, options = {}) {
  const {
    maxRetries = API_SETTINGS.FAL_MAX_RETRIES,
    baseDelay = 1000,
    operationName = "FAL operation",
  } = options;

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      if (attempt < maxRetries) {
        const delay = baseDelay * Math.pow(2, attempt);
        console.log(`[FAL] ${operationName} failed (attempt ${attempt + 1}/${maxRetries + 1}), retrying in ${delay}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  console.error(`[FAL] ${operationName} failed after ${maxRetries + 1} attempts`);
  throw lastError;
}
