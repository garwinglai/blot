/**
 * Claude API Timeout Wrapper
 *
 * BUG-2: Wraps Claude API calls with configurable timeout to prevent hanging requests.
 * Similar to FAL timeout wrapper - ensures we fail fast if Claude hangs.
 */

import { API_SETTINGS } from "../config";

/**
 * Wrap a Claude model.invoke() call with a timeout
 *
 * @param {Object} model - The Claude model instance (from createChatModel or createVisionModel)
 * @param {Array} messages - Messages array to pass to model.invoke()
 * @param {Object} options - Options
 * @param {number} options.timeout - Timeout in milliseconds (default: 30000)
 * @param {string} options.operation - Description of operation for error messages
 * @returns {Promise} Resolves with Claude result or rejects with timeout error
 */
export async function invokeWithTimeout(model, messages, options = {}) {
  const {
    timeout = API_SETTINGS.CLAUDE_TIMEOUT_MS,
    operation = "Claude API call",
  } = options;

  let timeoutId;

  const timeoutPromise = new Promise((_, reject) => {
    timeoutId = setTimeout(() => {
      reject(new Error(`${operation} timed out after ${timeout}ms`));
    }, timeout);
  });

  const startTime = Date.now();
  console.log(`[Claude] Starting ${operation} (timeout: ${timeout}ms)...`);

  try {
    const result = await Promise.race([model.invoke(messages), timeoutPromise]);
    clearTimeout(timeoutId);

    const duration = Date.now() - startTime;
    console.log(`[Claude] ${operation} completed in ${duration}ms`);

    return result;
  } catch (error) {
    clearTimeout(timeoutId);

    const duration = Date.now() - startTime;
    if (error.message.includes("timed out")) {
      console.error(`[Claude] ${operation} timed out after ${duration}ms`);
    } else {
      console.error(`[Claude] ${operation} failed after ${duration}ms:`, error.message);
    }

    throw error;
  }
}

/**
 * Retry a Claude operation with exponential backoff
 *
 * @param {Function} operation - Async function that calls Claude
 * @param {Object} options - Retry options
 * @param {number} options.maxRetries - Maximum retry attempts (default: 2)
 * @param {number} options.baseDelay - Base delay between retries in ms (default: 1000)
 * @param {string} options.operationName - Name for logging
 * @returns {Promise} Result of successful operation
 */
export async function retryClaudeWithBackoff(operation, options = {}) {
  const {
    maxRetries = 2,
    baseDelay = API_SETTINGS.RETRY_DELAY_MS || 1000,
    operationName = "Claude operation",
  } = options;

  let lastError;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await operation();
    } catch (error) {
      lastError = error;

      // Don't retry on certain errors
      if (error.message.includes("invalid_api_key") || error.message.includes("authentication")) {
        console.error(`[Claude] ${operationName} failed with auth error, not retrying`);
        throw error;
      }

      if (attempt < maxRetries) {
        const delay = baseDelay * Math.pow(2, attempt);
        console.log(`[Claude] ${operationName} failed (attempt ${attempt + 1}/${maxRetries + 1}), retrying in ${delay}ms...`);
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  console.error(`[Claude] ${operationName} failed after ${maxRetries + 1} attempts`);
  throw lastError;
}
