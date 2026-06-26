/**
 * The browser's IANA timezone (e.g. "America/Los_Angeles"). Sent with chat + report requests so
 * the server (UTC in production) renders human-facing dates in the user's zone, not its own.
 * Returns null when unavailable — the server falls back to its zone. Call this client-side.
 */
export function getUserTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}
