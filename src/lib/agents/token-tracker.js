/**
 * Token Tracking Utility
 * 
 * Helper functions to extract and track token usage from LangChain responses
 */

/**
 * Extract token usage from a LangChain response
 * @param {Object} response - LangChain response object
 * @returns {Object} Token usage object with prompt_tokens, completion_tokens, total_tokens
 */
export function extractTokenUsage(response) {
  // Try multiple possible locations for token usage
  let usage = {};
  
  const metadata = response?.response_metadata || {};
  
  // Check response_metadata.usage (actual structure from LangChain)
  if (metadata.usage) {
    usage = metadata.usage;
  }
  // Check response_metadata.tokenUsage (camelCase variant)
  else if (metadata.tokenUsage) {
    usage = {
      prompt_tokens: metadata.tokenUsage.promptTokens || 0,
      completion_tokens: metadata.tokenUsage.completionTokens || 0,
      total_tokens: metadata.tokenUsage.totalTokens || 0,
    };
  }
  // Check response_metadata.token_usage (snake_case variant)
  else if (metadata.token_usage) {
    usage = metadata.token_usage;
  }
  // Check response_metadata directly for prompt_tokens
  else if (metadata.prompt_tokens !== undefined) {
    usage = metadata;
  }
  // Check response.usage_metadata (alternative location)
  else if (response?.usage_metadata) {
    usage = response.usage_metadata;
  }
  // Check response directly
  else if (response?.prompt_tokens !== undefined) {
    usage = response;
  }
  
  // Extract values with fallbacks
  const promptTokens = usage.prompt_tokens || usage.promptTokens || 0;
  const completionTokens = usage.completion_tokens || usage.completionTokens || 0;
  const totalTokens = usage.total_tokens || usage.totalTokens || 0;
  
  return {
    prompt_tokens: promptTokens,
    completion_tokens: completionTokens,
    total_tokens: totalTokens,
  };
}

/**
 * Extract token usage from multiple responses and sum them
 * @param {Array} responses - Array of LangChain response objects
 * @returns {Object} Combined token usage
 */
export function extractCombinedTokenUsage(responses) {
  const combined = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };
  
  if (Array.isArray(responses)) {
    responses.forEach((response) => {
      const usage = extractTokenUsage(response);
      combined.prompt_tokens += usage.prompt_tokens;
      combined.completion_tokens += usage.completion_tokens;
      combined.total_tokens += usage.total_tokens;
    });
  } else if (responses) {
    const usage = extractTokenUsage(responses);
    combined.prompt_tokens = usage.prompt_tokens;
    combined.completion_tokens = usage.completion_tokens;
    combined.total_tokens = usage.total_tokens;
  }
  
  return combined;
}

