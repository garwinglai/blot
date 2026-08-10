/**
 * What competitor research has ALREADY run in this conversation.
 *
 * Tool results never reach the model on a later turn — toMessages() rebuilds the
 * history from role + content and drops everything else — so Blot has no record
 * of a search it ran three turns ago. Left alone it silently re-runs
 * research_competitor_ads mid-build (a fresh PAID Ad Library pull), and every
 * run stamps research_results onto that turn's message, so the "View N
 * competitor ads" card renders again on a turn where the user never asked for
 * research. That is the lingering-panel bug: not a stale card, a second real
 * search.
 *
 * The record already exists on the conversation's own messages
 * (metadata.research_results — the same rows /api/research/latest reads). This
 * module reads it back so the prompt can tell Blot what it already pulled, and
 * the tool can serve a repeat of the same search from it instead of buying it
 * twice.
 */

/** Same keyword however it was typed. */
function normalizeTerm(term) {
  return String(term || "").toLowerCase().replace(/\s+/g, " ").trim();
}

/**
 * A search is the whole param set, not just the keyword: the same words under a
 * different media type or country are a different result set (and a different
 * cursor), so they're a genuinely new pull.
 */
export function researchKey({ search_term, media_type, country } = {}) {
  return [
    normalizeTerm(search_term),
    String(media_type || "ALL").toUpperCase(),
    String(country || "US").toUpperCase(),
  ].join("::");
}

/**
 * Every distinct search this conversation has run, oldest first, one entry per
 * param set. When the same search appears more than once (a thread that ran
 * before this dedupe existed), the newest one that actually returned ads wins —
 * the panel's "load more" extends the ads array on the message it came from, so
 * the fullest copy is the one worth remembering.
 *
 * @param {Array} history - chat_messages rows ({ role, content, metadata })
 */
export function collectPriorResearch(history = []) {
  const byKey = new Map();
  for (const message of Array.isArray(history) ? history : []) {
    const r = message?.metadata?.research_results;
    if (!r?.search_term) continue;
    const key = researchKey(r);
    const ads = Array.isArray(r.ads) ? r.ads : [];
    const previous = byKey.get(key);
    // Never let a later empty stamp erase a pull that had ads.
    if (previous && previous.ads.length > 0 && ads.length === 0) continue;
    byKey.set(key, {
      key,
      search_term: r.search_term,
      media_type: String(r.media_type || "ALL").toUpperCase(),
      country: String(r.country || "US").toUpperCase(),
      fetched_at: r.fetched_at || null,
      ads,
    });
  }
  return [...byKey.values()];
}

/** The prior pull matching these exact params, or null. */
export function findPriorResearch(priorResearch, params) {
  const key = researchKey(params);
  return (priorResearch || []).find((p) => p.key === key) || null;
}

/**
 * Model-facing summary of a prior pull. Deliberately NOT the raw ads: those
 * carry image URLs and full ad copy, and handing 50 of them back through a tool
 * result costs more than the search we just avoided. Blot only needs to know
 * what is already on the table and who it came from.
 */
export function summarizePriorResearch(entry, { adLimit = 8 } = {}) {
  if (!entry) return null;
  return {
    search_term: entry.search_term,
    media_type: entry.media_type,
    country: entry.country,
    ad_count: entry.ads.length,
    fetched_at: entry.fetched_at,
    ads: entry.ads.slice(0, adLimit).map((ad) => ({
      brand: ad.page_name || "Unknown brand",
      headline: ad.ad_creative_link_titles?.[0] || null,
      copy: (ad.ad_creative_bodies?.[0] || "").slice(0, 160) || null,
      running_since: ad.ad_delivery_start_time
        ? String(ad.ad_delivery_start_time).slice(0, 10)
        : null,
    })),
  };
}

/** "statics + video" reads better to a model than "ALL". */
function mediaLabel(mediaType) {
  switch (mediaType) {
    case "IMAGE": return "statics";
    case "VIDEO": return "video";
    case "MEME": return "meme statics";
    case "IMAGE_AND_MEME": return "statics";
    default: return "statics + video";
  }
}

/**
 * The system-prompt block. One line per search already run, so Blot answers
 * from what it has instead of paying to re-learn it.
 */
export function renderPriorResearchBlock(priorResearch) {
  const entries = (priorResearch || []).filter((p) => p?.search_term);
  if (entries.length === 0) return "";

  const lines = entries.map((p) => {
    const params = `${mediaLabel(p.media_type)}, ${p.country}`;
    if (p.ads.length === 0) {
      return `- "${p.search_term}" (${params}) returned nothing. A different keyword is the only thing that changes that.`;
    }
    const brands = [...new Set(p.ads.map((a) => a.page_name).filter(Boolean))]
      .slice(0, 6)
      .join(", ");
    return `- "${p.search_term}" (${params}) → ${p.ads.length} ads${brands ? `, from ${brands}` : ""}.`;
  });

  return [
    "[COMPETITOR RESEARCH ALREADY RUN THIS CHAT]",
    ...lines,
    "These are already pulled and still on screen: the user opens them any time from the Research panel in the sidebar. Do NOT call research_competitor_ads again for a search listed above — it spends another paid pull and drops a second identical card into the chat, which reads as a bug. Call it only for a genuinely new keyword, market, or format the user asks for. If you need a closer look at one of these ads, ask the user to drag it from the Research panel into the chat.",
  ].join("\n");
}
