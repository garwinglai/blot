/**
 * Lead Transformation Utilities
 * Transform extracted data to database format
 */

// Common stop words to filter from search names
const STOP_WORDS = new Set([
  "find", "me", "get", "list", "of", "the", "a", "an", "and", "or", "in", "at",
  "for", "to", "with", "that", "are", "is", "who", "which", "all", "any",
  "looking", "search", "want", "need", "companies", "company", "businesses",
]);

/**
 * Fit as many complete words as possible within maxLength
 */
function fitWordsToLength(words, maxLength) {
  let result = "";
  for (const word of words) {
    const candidate = result ? `${result} ${word}` : word;
    if (candidate.length <= maxLength) {
      result = candidate;
    } else {
      break;
    }
  }
  return result || words[0]?.slice(0, maxLength) || "Search";
}

/**
 * Generate a short name from a search query
 * Extracts key terms and creates a concise label
 */
export function generateSearchName(query, maxLength = 30) {
  const words = query
    .toLowerCase()
    .replace(/[^\w\s]/g, "")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP_WORDS.has(w));

  if (words.length === 0) {
    const fallbackWords = query.trim().split(/\s+/);
    return fitWordsToLength(fallbackWords, maxLength);
  }

  const capitalizedWords = words.map((w) => w.charAt(0).toUpperCase() + w.slice(1));
  return fitWordsToLength(capitalizedWords, maxLength);
}

/**
 * Transform Firecrawl extracted data to lead record format
 */
export function transformFirecrawlLead(item, userId, searchId, enrichmentKeys) {
  const enrichments = {};
  for (const key of enrichmentKeys) {
    if (item[key] !== undefined && item[key] !== null) {
      enrichments[key] = item[key];
    }
  }

  return {
    user_id: userId,
    search_id: searchId,
    url: item.sourceUrl || item.url,
    title: item.title || item.company_name || "Unknown Company",
    email: item.email || null,
    phone: item.phone || null,
    enrichments,
    verified: false,
  };
}
