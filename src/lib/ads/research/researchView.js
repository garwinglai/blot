/**
 * The Ad Library's VIEW — the committed choices that decide what is on the grid,
 * in the shape the workspace trail records so back and forward can replay them.
 *
 * ⚠️ IT IS THE ASK, NOT THE ANSWER. A view holds the search that was run and the
 * controls narrowing it; it never holds the ads that came back. That is what
 * makes a step cheap to keep (twenty of them are twenty small objects) and what
 * makes replaying one honest: the panel re-derives the grid from the ask, served
 * out of the session's result cache, so stepping back shows what that search
 * actually found rather than a snapshot that may be an hour stale.
 *
 * ⚠️ AND IT IS FLAT, WITH SCALAR VALUES ONLY. panelTrail keys a place off the
 * view's entries, so a nested object or an array would compare by identity and
 * every render would look like a new place.
 */

const FORMAT_WORDS = { image: "images", video: "video ads", carousel: "carousels" };
const SORT_WORDS = { newest: "newest first", longest: "longest running" };

/**
 * What the back button says a step was. Named from the search first, because
 * that is what the owner remembers doing — the narrowing controls are only worth
 * saying when they are the thing that changed.
 */
export function researchViewLabel(view) {
  if (!view) return "Competitor ads";
  const subject = view.pageId
    ? `${view.term || "that advertiser"}'s ads`
    : view.term
      ? `“${view.term}”`
      : "Competitor ads";

  const narrowed = [];
  if (FORMAT_WORDS[view.format]) narrowed.push(FORMAT_WORDS[view.format]);
  if (view.maxDays && view.maxDays !== "any") narrowed.push(`under ${view.maxDays} days`);
  if (SORT_WORDS[view.sortBy]) narrowed.push(SORT_WORDS[view.sortBy]);
  if (view.status === "INACTIVE") narrowed.push("stopped ads");
  else if (view.status === "ALL") narrowed.push("active and stopped");
  if (view.country && view.country !== "US") narrowed.push(view.country);

  return narrowed.length ? `${subject}, ${narrowed.join(", ")}` : subject;
}

/**
 * Identity of a RESULT SET, for the session cache that makes a replayed search
 * free.
 *
 * ⚠️ EVERY PROVIDER PARAMETER IS IN IT, AND THE VIEW-ONLY CONTROLS ARE NOT.
 * Format, running time and sort sift and reorder ads already fetched, so they
 * share a cache entry; country, status and media type change what the provider
 * returns, so each is its own set. Leaving one out would serve the wrong corpus
 * from cache with nothing on screen to say so.
 */
export function researchCacheKey({ term, pageId, country, status, media }) {
  return [
    pageId ? `page:${pageId}` : `query:${(term || "").trim().toLowerCase()}`,
    country || "US",
    status || "ACTIVE",
    media || "ALL",
  ].join("|");
}
