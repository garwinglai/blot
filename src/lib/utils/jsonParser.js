/**
 * Safe JSON Parsing Utility
 *
 * Provides robust JSON extraction and parsing from AI responses
 * with detailed error messages for debugging.
 */

/**
 * Extract and parse JSON from an AI response string
 * Handles common edge cases like multiple JSON objects, trailing commas, etc.
 *
 * @param {string} responseText - Raw response text from AI
 * @param {string} context - Context for error messages (e.g., "copy generation")
 * @returns {Object} Parsed JSON object
 * @throws {Error} If no valid JSON found or parsing fails
 */
export function parseJsonFromResponse(responseText, context = "AI response") {
  if (!responseText || typeof responseText !== "string") {
    throw new Error(`[${context}] Empty or invalid response text`);
  }

  // Try to find JSON in the response
  // First attempt: look for a JSON code block
  const codeBlockMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    try {
      return JSON.parse(codeBlockMatch[1].trim());
    } catch (e) {
      // Continue to next extraction method
    }
  }

  // Second attempt: find outermost curly braces
  // Use a more robust approach than simple regex
  const jsonMatch = extractOutermostJson(responseText);

  if (!jsonMatch) {
    // Provide helpful error with snippet of response
    const snippet = responseText.substring(0, 200).replace(/\n/g, " ");
    throw new Error(
      `[${context}] No valid JSON found in response. Preview: "${snippet}..."`
    );
  }

  try {
    // Attempt to parse the extracted JSON
    return JSON.parse(jsonMatch);
  } catch (parseError) {
    // Try to fix common JSON issues
    const fixedJson = attemptJsonFix(jsonMatch);
    if (fixedJson) {
      try {
        const result = JSON.parse(fixedJson);
        console.log(`[${context}] JSON parsing succeeded after auto-fix`);
        return result;
      } catch (e) {
        // Fall through to error
      }
    }

    // Provide detailed error
    throw new Error(
      `[${context}] Invalid JSON: ${parseError.message}. ` +
        `Near: "${jsonMatch.substring(0, 100)}..."`
    );
  }
}

/**
 * Extract the outermost JSON object from a string
 * Handles nested braces correctly
 *
 * @param {string} text - Text containing JSON
 * @returns {string|null} Extracted JSON string or null
 */
function extractOutermostJson(text) {
  const startIndex = text.indexOf("{");
  if (startIndex === -1) return null;

  let depth = 0;
  let inString = false;
  let escapeNext = false;

  for (let i = startIndex; i < text.length; i++) {
    const char = text[i];

    if (escapeNext) {
      escapeNext = false;
      continue;
    }

    if (char === "\\") {
      escapeNext = true;
      continue;
    }

    if (char === '"' && !escapeNext) {
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (char === "{") depth++;
      else if (char === "}") {
        depth--;
        if (depth === 0) {
          return text.substring(startIndex, i + 1);
        }
      }
    }
  }

  // If we didn't find a complete object, return what we have
  // (might be truncated response)
  return text.substring(startIndex);
}

/**
 * Attempt to fix common JSON issues
 *
 * @param {string} jsonString - Potentially malformed JSON
 * @returns {string|null} Fixed JSON or null if unfixable
 */
function attemptJsonFix(jsonString) {
  let fixed = jsonString;

  // Remove trailing commas before ] or }
  fixed = fixed.replace(/,(\s*[}\]])/g, "$1");

  // Remove comments (// style)
  fixed = fixed.replace(/\/\/[^\n]*/g, "");

  // Replace single quotes with double quotes (outside of strings)
  // This is a simple heuristic that may not work for all cases
  fixed = fixed.replace(/'([^']+)':/g, '"$1":');

  // Try to close unclosed brackets/braces
  const openBraces = (fixed.match(/\{/g) || []).length;
  const closeBraces = (fixed.match(/\}/g) || []).length;
  const openBrackets = (fixed.match(/\[/g) || []).length;
  const closeBrackets = (fixed.match(/\]/g) || []).length;

  // Add missing closing braces
  for (let i = 0; i < openBraces - closeBraces; i++) {
    fixed += "}";
  }

  // Add missing closing brackets
  for (let i = 0; i < openBrackets - closeBrackets; i++) {
    fixed += "]";
  }

  return fixed !== jsonString ? fixed : null;
}

/**
 * Validate that a parsed JSON object has required fields
 *
 * @param {Object} obj - Parsed JSON object
 * @param {string[]} requiredFields - List of required field names
 * @param {string} context - Context for error messages
 * @throws {Error} If required fields are missing
 */
export function validateRequiredFields(obj, requiredFields, context = "JSON") {
  const missing = requiredFields.filter((field) => !(field in obj));

  if (missing.length > 0) {
    throw new Error(
      `[${context}] Missing required fields: ${missing.join(", ")}`
    );
  }
}

/**
 * Safe JSON parse with fallback
 * Returns default value instead of throwing on error
 *
 * @param {string} text - Text to parse
 * @param {*} defaultValue - Default value if parsing fails
 * @param {string} context - Context for logging
 * @returns {*} Parsed JSON or default value
 */
export function safeJsonParse(text, defaultValue = null, context = "JSON") {
  try {
    return parseJsonFromResponse(text, context);
  } catch (error) {
    console.warn(`[${context}] JSON parse failed, using default:`, error.message);
    return defaultValue;
  }
}

/**
 * Parse a JSON array from an AI response string
 * Similar to parseJsonFromResponse but for arrays
 *
 * @param {string} responseText - Raw response text from AI
 * @param {string} context - Context for error messages
 * @returns {Array} Parsed JSON array
 * @throws {Error} If no valid JSON array found or parsing fails
 */
export function parseJsonArrayFromResponse(responseText, context = "AI response") {
  if (!responseText || typeof responseText !== "string") {
    throw new Error(`[${context}] Empty or invalid response text`);
  }

  // Try to find JSON array in the response
  // First attempt: look for a JSON code block
  const codeBlockMatch = responseText.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (codeBlockMatch) {
    const content = codeBlockMatch[1].trim();
    if (content.startsWith("[")) {
      try {
        return JSON.parse(content);
      } catch (e) {
        // Continue to next extraction method
      }
    }
  }

  // Second attempt: find outermost square brackets
  const jsonMatch = extractOutermostJsonArray(responseText);

  if (!jsonMatch) {
    // Provide helpful error with snippet of response
    const snippet = responseText.substring(0, 200).replace(/\n/g, " ");
    throw new Error(
      `[${context}] No valid JSON array found in response. Preview: "${snippet}..."`
    );
  }

  try {
    return JSON.parse(jsonMatch);
  } catch (parseError) {
    // Try to fix common JSON issues
    const fixedJson = attemptJsonFix(jsonMatch);
    if (fixedJson) {
      try {
        const result = JSON.parse(fixedJson);
        console.log(`[${context}] JSON array parsing succeeded after auto-fix`);
        return result;
      } catch (e) {
        // Fall through to error
      }
    }

    throw new Error(
      `[${context}] Invalid JSON array: ${parseError.message}. ` +
        `Near: "${jsonMatch.substring(0, 100)}..."`
    );
  }
}

/**
 * Extract the outermost JSON array from a string
 * Handles nested brackets correctly
 *
 * @param {string} text - Text containing JSON array
 * @returns {string|null} Extracted JSON string or null
 */
function extractOutermostJsonArray(text) {
  const startIndex = text.indexOf("[");
  if (startIndex === -1) return null;

  let depth = 0;
  let inString = false;
  let escapeNext = false;

  for (let i = startIndex; i < text.length; i++) {
    const char = text[i];

    if (escapeNext) {
      escapeNext = false;
      continue;
    }

    if (char === "\\") {
      escapeNext = true;
      continue;
    }

    if (char === '"' && !escapeNext) {
      inString = !inString;
      continue;
    }

    if (!inString) {
      if (char === "[") depth++;
      else if (char === "]") {
        depth--;
        if (depth === 0) {
          return text.substring(startIndex, i + 1);
        }
      }
    }
  }

  // If we didn't find a complete array, return what we have
  return text.substring(startIndex);
}

/**
 * Safe JSON array parse with fallback
 * Returns default value instead of throwing on error
 *
 * @param {string} text - Text to parse
 * @param {Array} defaultValue - Default value if parsing fails
 * @param {string} context - Context for logging
 * @returns {Array} Parsed JSON array or default value
 */
export function safeJsonArrayParse(text, defaultValue = [], context = "JSON") {
  try {
    return parseJsonArrayFromResponse(text, context);
  } catch (error) {
    console.warn(`[${context}] JSON array parse failed, using default:`, error.message);
    return defaultValue;
  }
}
