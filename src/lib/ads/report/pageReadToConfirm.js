// How long a stored landing-page read stands in for a fresh one (pageAuditStore AUDIT_REUSE_WINDOW_MS).
const REUSE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * Whether to ask the owner, before Reanalyze, if they changed their website since Blot last
 * read it — and from what date.
 *
 * ⚠️ ONLY WHEN A STORED READ WOULD BE REUSED. A page read in the last week stands in for a fresh
 * one, which is right unless the owner changed the page, and only they know that. Older reads
 * are read again anyway, so asking about them would be a question with no effect.
 *
 * @param {Array} landingPages  the last report's pages (signals.break_even.landing_pages)
 * @returns {{ since: string } | null}  the oldest reusable read's date, or null to skip the ask
 */
export function pageReadToConfirm(landingPages, now = Date.now()) {
  const reusable = (landingPages || [])
    .map((p) => Date.parse(p?.analyzed_at))
    .filter((t) => Number.isFinite(t) && now - t < REUSE_WINDOW_MS);
  if (!reusable.length) return null;
  return { since: new Date(Math.min(...reusable)).toISOString() };
}
