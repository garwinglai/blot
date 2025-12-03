/**
 * Shared Utility Functions
 * 
 * Common helpers used across multiple agents.
 */

/**
 * Extract JSON from markdown code blocks
 * LLMs sometimes wrap JSON in ```json ... ``` blocks
 */
export function extractJSON(content) {
  // Remove markdown code blocks if present
  const jsonMatch = content.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
  if (jsonMatch) {
    return jsonMatch[1].trim();
  }
  // Return as-is if no markdown wrapper
  return content.trim();
}

/**
 * Decode HTML entities that LLMs might include
 */
export function decodeHtmlEntities(str) {
  return str
    .replace(/&apos;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

/**
 * Safely parse JSON with HTML entity decoding
 */
export function safeParseJson(content) {
  try {
    const jsonMatch = content.match(/\{[\s\S]*\}/);
    let jsonStr = jsonMatch ? jsonMatch[0] : content;
    jsonStr = decodeHtmlEntities(jsonStr);
    return JSON.parse(jsonStr);
  } catch (e) {
    console.error("❌ Failed to parse JSON:", e);
    return null;
  }
}

/**
 * Parse natural language date to ISO timestamp
 */
export function parseToTimestamp(dateStr) {
  if (!dateStr) return null;

  const now = new Date();
  const lower = dateStr.toLowerCase().trim();

  // Handle "today"
  if (lower === "today" || lower === "now") {
    return now.toISOString();
  }

  // Handle "tomorrow"
  if (lower === "tomorrow") {
    const tomorrow = new Date(now);
    tomorrow.setDate(tomorrow.getDate() + 1);
    return tomorrow.toISOString();
  }

  // Handle "next Monday", "next week", etc.
  if (lower.startsWith("next ")) {
    const dayName = lower.replace("next ", "");
    const dayMap = {
      monday: 1, mon: 1,
      tuesday: 2, tue: 2, tues: 2,
      wednesday: 3, wed: 3,
      thursday: 4, thu: 4, thur: 4, thurs: 4,
      friday: 5, fri: 5,
      saturday: 6, sat: 6,
      sunday: 0, sun: 0,
    };

    if (dayMap[dayName] !== undefined) {
      const targetDay = dayMap[dayName];
      const currentDay = now.getDay();
      let daysToAdd = targetDay - currentDay;
      if (daysToAdd <= 0) daysToAdd += 7;

      const nextDate = new Date(now);
      nextDate.setDate(now.getDate() + daysToAdd);
      return nextDate.toISOString();
    }

    if (dayName === "week") {
      const nextWeek = new Date(now);
      nextWeek.setDate(now.getDate() + 7);
      return nextWeek.toISOString();
    }
  }

  // Try to parse as ISO date or standard format
  const parsed = new Date(dateStr);
  if (!isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }

  // Default to today if can't parse
  return now.toISOString();
}

/**
 * Get user's timezone (server-side fallback)
 * TODO: Pass timezone from client in API request
 */
export function getUserTimezone() {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}

/**
 * Format date in a readable way for AI prompts
 */
export function formatReadableDate(date, timezone) {
  return date.toLocaleString("en-US", {
    timeZone: timezone,
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });
}

