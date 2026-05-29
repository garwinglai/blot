/**
 * Pure helpers + shape utilities for creative_cohort_drafts.
 *
 * The cohort draft is the source of truth for the creative editor (the
 * 3-column UI built in Phase 5C). Lives in Postgres at
 * creative_cohort_drafts; persisted shape mirrors what this file produces.
 *
 * Keeping these helpers PURE and side-effect-free so the API route, the
 * SWR hook, and tests can all share derivation logic without touching
 * any imports beyond JS itself.
 *
 * Shape per creative (one row in draft.creatives):
 * {
 *   ad_index: number,
 *   ad_set_role: 'cold' | 'retargeting' | string,
 *   angle: { label?, framework?, awareness_level? } | null,
 *   asset_id: string (uuid) | null,
 *   landing_url: string | null,   // per-ad destination; falls back to plan.product.product_url
 *   cta: string | null,
 *   copy: {
 *     primary_texts: [{ text, length }],
 *     headlines: [{ text, length }],
 *     descriptions: [{ text, length }],
 *   },
 *   status: 'empty' | 'in_progress' | 'complete',
 * }
 *
 * Lock state shape:
 * locked_state: { [ad_index]: { angle, asset, landing_url, cta, copy } }  // booleans
 *
 * Required rows for "complete" status:
 *   angle, asset_id, cta, ≥1 primary_text, ≥1 headline.
 * Description is optional (Meta accepts ads without it on most placements).
 * Landing URL is optional at the row level (the plan-level URL is the
 * fallback); only required by the time of push.
 *
 * Hook was removed (2026-05-26): it was a Blot abstraction that doubled
 * as a "short body" and shipped to Meta as an extra `bodies` entry. The
 * second primary text (short body) was removed (2026-05-28): the default
 * push only ships bodies[0], so each ad now generates one primary text
 * (Meta bodies[0]). Message variety comes from the cohort of distinct
 * angles, not within-ad body variants.
 */

// ── Canonical row keys ───────────────────────────────────────────────────

export const ROW_KEYS = ["angle", "asset", "landing_url", "cta", "copy"];

// Required rows for an ad to count as "complete". Description and
// landing_url are optional (landing_url falls back to plan-level URL).
const REQUIRED_FOR_COMPLETE = ["angle", "asset", "cta", "copy"];

// ── Status derivation ────────────────────────────────────────────────────

/**
 * Whether a single row on a creative has been populated. Used by both
 * the status derivation and the UI to render checkmarks.
 */
export function isRowFilled(creative, rowKey) {
  if (!creative) return false;
  switch (rowKey) {
    case "angle":
      return Boolean(creative.angle && (creative.angle.label || creative.angle.framework));
    case "asset":
      return Boolean(creative.asset_id);
    case "landing_url":
      return typeof creative.landing_url === "string" && creative.landing_url.trim().length > 0;
    case "cta":
      return typeof creative.cta === "string" && creative.cta.trim().length > 0;
    case "copy": {
      const c = creative.copy || {};
      const primary = (c.primary_texts || []).some((p) => p?.text && p.text.trim().length > 0);
      const headline = (c.headlines || []).some((h) => h?.text && h.text.trim().length > 0);
      return primary && headline;
    }
    default:
      return false;
  }
}

/**
 * Derived status for a single creative.
 *   empty:       no rows filled
 *   in_progress: some rows filled but not all required
 *   complete:    every required row filled
 */
export function deriveStatus(creative) {
  if (!creative) return "empty";
  const filled = ROW_KEYS.map((k) => isRowFilled(creative, k));
  const filledCount = filled.filter(Boolean).length;
  if (filledCount === 0) return "empty";
  const allRequired = REQUIRED_FOR_COMPLETE.every((k) => isRowFilled(creative, k));
  return allRequired ? "complete" : "in_progress";
}

/**
 * Re-derive status on every creative in the draft. Safe to call on
 * every mutation — the API route and the hook both call this.
 */
export function reconcileStatuses(creatives) {
  if (!Array.isArray(creatives)) return [];
  return creatives.map((c) => ({ ...c, status: deriveStatus(c) }));
}

// ── Lock helpers ─────────────────────────────────────────────────────────

/**
 * Read whether a specific row on a specific ad is locked.
 * Defaults to false when the lock_state has no entry yet.
 */
export function isRowLocked(lockedState, adIndex, rowKey) {
  if (!lockedState || typeof lockedState !== "object") return false;
  const adEntry = lockedState[adIndex] || lockedState[String(adIndex)];
  if (!adEntry) return false;
  return Boolean(adEntry[rowKey]);
}

/**
 * Return a new lockedState with the specified (adIndex, rowKey) toggled.
 * Pure: doesn't mutate the input.
 */
export function toggleLock(lockedState, adIndex, rowKey) {
  if (!ROW_KEYS.includes(rowKey)) return lockedState;
  const next = { ...(lockedState || {}) };
  const key = String(adIndex);
  const adEntry = { ...(next[key] || {}) };
  adEntry[rowKey] = !adEntry[rowKey];
  next[key] = adEntry;
  return next;
}

/**
 * Return a new lockedState with the row's lock set explicitly.
 */
export function setLock(lockedState, adIndex, rowKey, locked) {
  if (!ROW_KEYS.includes(rowKey)) return lockedState;
  const next = { ...(lockedState || {}) };
  const key = String(adIndex);
  const adEntry = { ...(next[key] || {}) };
  adEntry[rowKey] = Boolean(locked);
  next[key] = adEntry;
  return next;
}

// ── Counts + completeness ────────────────────────────────────────────────

/**
 * Derive top-level counts for the editor's progress UI.
 * Returns { total, complete, in_progress, empty, allComplete }.
 */
export function deriveCounts(creatives) {
  if (!Array.isArray(creatives) || creatives.length === 0) {
    return { total: 0, complete: 0, in_progress: 0, empty: 0, allComplete: false };
  }
  const counts = { total: creatives.length, complete: 0, in_progress: 0, empty: 0 };
  for (const c of creatives) {
    // Always re-derive from content; never trust a stored status field
    // (callers may pass partially-updated objects).
    const status = deriveStatus(c);
    counts[status] = (counts[status] || 0) + 1;
  }
  return {
    ...counts,
    allComplete: counts.complete === counts.total,
  };
}

// ── Update single row (immutable patch) ──────────────────────────────────

/**
 * Apply a single row update to a creative immutably. Used by the API
 * route's PATCH handler.
 *
 * For rowKey='copy', value is expected to be the full copy object (or a
 * partial — we merge with existing).
 * For rowKey='angle', value is expected to be the angle object.
 * For other rows, value is the scalar (asset_id, landing_url, cta string).
 *
 * Returns a new creative with re-derived status.
 */
export function applyRowUpdate(creative, rowKey, value) {
  if (!creative) return creative;
  let next = { ...creative };
  switch (rowKey) {
    case "angle":
      next.angle = value || null;
      break;
    case "asset":
      next.asset_id = typeof value === "string" ? value : null;
      break;
    case "landing_url":
      next.landing_url = typeof value === "string" ? value : null;
      break;
    case "cta":
      next.cta = typeof value === "string" ? value : null;
      break;
    case "copy":
      next.copy = mergeCopy(creative.copy, value);
      break;
    default:
      return creative;
  }
  next.status = deriveStatus(next);
  return next;
}

/**
 * Merge partial copy patches with existing copy.
 * Each sub-array (primary_texts, headlines, descriptions) is REPLACED
 * when present in the patch (not appended) — so callers that want to
 * preserve other variants must include them in the patch.
 */
export function mergeCopy(existing, patch) {
  const base = existing || {};
  if (!patch) {
    return {
      primary_texts: base.primary_texts || [],
      headlines: base.headlines || [],
      descriptions: base.descriptions || [],
    };
  }
  return {
    primary_texts: Array.isArray(patch.primary_texts) ? patch.primary_texts : (base.primary_texts || []),
    headlines: Array.isArray(patch.headlines) ? patch.headlines : (base.headlines || []),
    descriptions: Array.isArray(patch.descriptions) ? patch.descriptions : (base.descriptions || []),
  };
}

// ── Seed (initial creative for a new draft) ──────────────────────────────

/**
 * Create a blank creative for a given ad index + role. Used when seeding
 * a fresh draft from the plan's intended ad count.
 */
export function makeBlankCreative({ ad_index, ad_set_role = "cold", landing_url = null }) {
  return {
    ad_index,
    ad_set_role,
    angle: null,
    asset_id: null,
    landing_url: landing_url || null,
    cta: null,
    copy: { primary_texts: [], headlines: [], descriptions: [] },
    // Meta placement list (feed, stories, reels, marketplace, etc.) for this
    // ad. null = Advantage+ auto-placement (Meta picks based on objective +
    // asset coverage — the recommended default). An explicit array narrows
    // to only those surfaces, used when the user's assets don't cover all
    // aspect ratios.
    placements: null,
    status: "empty",
  };
}

/**
 * Seed N blank creatives. Convenience for "create a draft for an
 * approved plan that needs M cold + N retargeting ads".
 *
 * @param {Array<{count: number, role: string}>} groups
 */
export function seedCreatives(groups) {
  const creatives = [];
  let idx = 0;
  for (const g of groups || []) {
    for (let i = 0; i < (g.count || 0); i++) {
      creatives.push(makeBlankCreative({ ad_index: idx++, ad_set_role: g.role || "cold" }));
    }
  }
  return creatives;
}

// ── Validation (server-side gate) ────────────────────────────────────────

/**
 * Defensive shape check for a creative coming in over the wire.
 * Returns { valid: boolean, reason: string|null }. Doesn't mutate.
 */
export function validateCreative(creative) {
  if (!creative || typeof creative !== "object") {
    return { valid: false, reason: "creative is not an object" };
  }
  if (typeof creative.ad_index !== "number") {
    return { valid: false, reason: "ad_index must be a number" };
  }
  if (creative.cta != null && typeof creative.cta !== "string") {
    return { valid: false, reason: "cta must be a string or null" };
  }
  if (creative.asset_id != null && typeof creative.asset_id !== "string") {
    return { valid: false, reason: "asset_id must be a uuid string or null" };
  }
  if (creative.landing_url != null && typeof creative.landing_url !== "string") {
    return { valid: false, reason: "landing_url must be a string or null" };
  }
  if (creative.copy && typeof creative.copy !== "object") {
    return { valid: false, reason: "copy must be an object" };
  }
  return { valid: true, reason: null };
}
