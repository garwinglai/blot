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

// Row keys the PATCH endpoint accepts. A superset of ROW_KEYS: name_override is
// editable but NOT part of completeness/status (ROW_KEYS drives that), so it
// lives here instead of polluting the fill logic. media_type + cards drive the
// carousel format: they aren't completeness rows on their own (the `asset` and
// `copy` rows read them), but the PATCH endpoint must accept them.
export const WRITABLE_ROW_KEYS = [...ROW_KEYS, "name_override", "media_type", "cards", "overlay", "text_placement", "display_link"];

// The creative's media format. `image` (default) = one image + optional 1:1/4:5/
// 9:16 crop variants. `carousel` = an ordered `cards[]` of 2–10 images, each with
// its own headline/description/cta/landing_url (the creative-level `copy` holds
// the shared primary text). `video` = a single video asset (Slice 2). One typed
// creative, one push dispatcher — no parallel per-format tables.
export const MEDIA_TYPES = ["image", "video", "carousel"];
export const MIN_CAROUSEL_CARDS = 2;
export const MAX_CAROUSEL_CARDS = 10;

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
      // Carousel's "asset" is its cards: filled once ≥2 cards carry an image.
      // The single asset_id is ignored for carousel (cards are the media).
      if (creative.media_type === "carousel") {
        const withImage = (creative.cards || []).filter((c) => c?.asset_id).length;
        return withImage >= MIN_CAROUSEL_CARDS;
      }
      return Boolean(creative.asset_id);
    case "landing_url":
      return typeof creative.landing_url === "string" && creative.landing_url.trim().length > 0;
    case "cta":
      return typeof creative.cta === "string" && creative.cta.trim().length > 0;
    case "copy": {
      const c = creative.copy || {};
      const primary = (c.primary_texts || []).some((p) => p?.text && p.text.trim().length > 0);
      // Carousel headlines live per-card, so the creative-level copy only needs
      // the shared primary text (Meta's top-level `message`).
      if (creative.media_type === "carousel") return primary;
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

/** The rows a creative still needs before it counts as complete, [] when it is. Same rule as deriveStatus. */
export function missingForComplete(creative) {
  return REQUIRED_FOR_COMPLETE.filter((k) => !isRowFilled(creative, k));
}

/**
 * Whether a creative has any USER-COMMITTED content yet — an image, a CTA,
 * or any copy text. Seeded boxes carry an angle + the plan-level landing_url
 * before the user has built anything, so `deriveStatus` reports them as
 * "in_progress". That's wrong for the editor's purposes: nothing has been
 * built into the box yet. The editor uses THIS to decide whether to show the
 * form/preview (started) or a true empty state (not started), and to render
 * the nav dot as "not started" instead of a misleading in-progress dot.
 *
 * Angle + landing_url alone do NOT count as started — they're seed metadata,
 * not work the user committed via "Use this creative" or a field edit.
 */
export function isCreativeStarted(creative) {
  if (!creative) return false;
  if (creative.asset_id) return true;
  if (typeof creative.cta === "string" && creative.cta.trim().length > 0) return true;
  const c = creative.copy || {};
  const anyText = (arr) => (arr || []).some((e) => e?.text && e.text.trim().length > 0);
  return anyText(c.primary_texts) || anyText(c.headlines) || anyText(c.descriptions);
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
    /**
     * The tidy URL drawn on the ad, when the real destination is not one anyone would want
     * to read. Meta calls it the display link and carries it as link_data.caption.
     *
     * ⚠️ IT IS NOT A SECOND DESTINATION AND CANNOT SEND ANYONE ANYWHERE. Meta prints it and
     * routes the click to `link`, which is why it is free text rather than a URL field —
     * and why Meta requires it to honestly describe where the click actually goes. Blank
     * clears it back to Meta's own default, the destination's domain.
     */
    case "display_link":
      next.display_link = typeof value === "string" && value.trim() ? value.trim() : null;
      break;
    case "cta":
      next.cta = typeof value === "string" ? value : null;
      break;
    case "copy":
      next.copy = mergeCopy(creative.copy, value);
      break;
    case "name_override":
      // A user rename of the ad. Blank clears it (falls back to the derived name).
      next.name_override = typeof value === "string" && value.trim() ? value.trim() : null;
      break;
    case "media_type":
      next.media_type = MEDIA_TYPES.includes(value) ? value : "image";
      break;
    case "cards":
      next.cards = normalizeCards(value);
      break;
    case "overlay":
      // The words burned into the picture. Rides with an asset change; null when
      // a redraw wrote words we can't read back, so a later "keep the words"
      // never replays text the current image doesn't actually show.
      next.overlay = normalizeOverlay(value);
      break;
    case "text_placement":
      // The owner's own answer on Meta's "Optimize text per person", for THIS ad.
      // ⚠️ null is a real value here and it is not "off" — it hands the call back
      // to the plan and then to the ad's copy (lib/ads/creative/textPlacement.js).
      next.text_placement = value === true || value === false
        ? { setting: value, decided_by: "user", scope: "ad", reason: null }
        : null;
      break;
    default:
      return creative;
  }
  next.status = deriveStatus(next);
  return next;
}

// ── Carousel cards ───────────────────────────────────────────────────────

/**
 * Coerce a carousel `cards` payload to the canonical shape: an ordered array of
 * { asset_id (uuid|null), headline, description, cta, landing_url } objects.
 * Trims strings, drops empties to null, caps at MAX_CAROUSEL_CARDS. Cards
 * without an image are kept (an in-progress card the user is still filling); the
 * `asset` completeness check counts only image-bearing cards.
 */
export function normalizeCards(input) {
  if (!Array.isArray(input)) return [];
  const str = (v) => (typeof v === "string" && v.trim() ? v.trim() : null);
  return input
    .map((c) => {
      if (!c || typeof c !== "object") return null;
      const asset_id = typeof c.asset_id === "string" && UUID_RE.test(c.asset_id) ? c.asset_id : null;
      return {
        asset_id,
        headline: str(c.headline),
        description: str(c.description),
        cta: str(c.cta),
        landing_url: str(c.landing_url),
      };
    })
    .filter(Boolean)
    .slice(0, MAX_CAROUSEL_CARDS);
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

// ── Bind (commit a full creative into one box) ───────────────────────────

/**
 * Normalize a copy payload coming from the bind path. The "Use this
 * creative" button (and Blot's generation) may hand us each text slot as a
 * plain string OR a `{ text, length }` object. Coerce everything to the
 * canonical `{ text, length }` shape, drop empties, and trim.
 *
 * Returns the standard copy object ({ primary_texts, headlines, descriptions }).
 */
export function normalizeCopyInput(copy) {
  const norm = (arr) =>
    (Array.isArray(arr) ? arr : [])
      .map((e) => {
        const raw = typeof e === "string" ? e : e?.text || "";
        const text = typeof raw === "string" ? raw.trim() : "";
        return text ? { text, length: text.length } : null;
      })
      .filter(Boolean);
  const c = copy || {};
  return {
    primary_texts: norm(c.primary_texts),
    headlines: norm(c.headlines),
    descriptions: norm(c.descriptions),
  };
}

/**
 * Apply a full creative bind to a single box immutably. This is the
 * "Use this creative" commit: one click writes angle + asset + copy + cta
 * (+ optional landing_url) into one ad slot at once, then re-derives status.
 *
 * Unlike applyRowUpdate (one row), this lands every field the generation
 * produced together so the box goes straight to `complete` when the
 * payload is whole. Fields left out of `bind` are preserved.
 *
 * @param {Object} creative - the existing box (from draft.creatives[idx])
 * @param {Object} bind - { angle?, asset_id?, copy?, cta?, landing_url? }
 * @returns {Object} new creative with re-derived status
 */
export function applyBind(creative, bind) {
  if (!creative || !bind) return creative;
  let next = { ...creative };
  // Media type first — the asset/copy completeness checks branch on it.
  if (bind.media_type != null) next = applyRowUpdate(next, "media_type", bind.media_type);
  if (bind.cards != null) next = applyRowUpdate(next, "cards", bind.cards);
  if (bind.angle != null) next = applyRowUpdate(next, "angle", bind.angle);
  // Multi-ratio bind: when a variant set is provided, store it and derive the
  // PRIMARY asset_id from the 1:1 (falling back to an explicit asset_id, then
  // the first available variant). This keeps status/bridge/push — all keyed on
  // asset_id — working unchanged while the box also carries every ratio.
  if (bind.asset_variants != null) {
    const variants = normalizeAssetVariants(bind.asset_variants);
    next.asset_variants = variants;
    const primaryId =
      variants?.["1:1"]?.asset_id ||
      (typeof bind.asset_id === "string" ? bind.asset_id : null) ||
      firstVariantAssetId(variants);
    if (primaryId) next = applyRowUpdate(next, "asset", primaryId);
  } else if (bind.asset_id != null) {
    next = applyRowUpdate(next, "asset", bind.asset_id);
  }
  if (bind.cta != null) next = applyRowUpdate(next, "cta", bind.cta);
  if (typeof bind.landing_url === "string") {
    next = applyRowUpdate(next, "landing_url", bind.landing_url);
  }
  if (bind.copy != null) {
    next = applyRowUpdate(next, "copy", normalizeCopyInput(bind.copy));
  }
  // The words that were BURNED INTO the picture. Not a completeness row and not
  // Meta copy — it's a record of what the image itself says, and it only existed
  // inside one build's brief map until now. Without it a redraw cannot keep an
  // ad's words, because there is nothing left to read them from: the only other
  // copy is the `generation_prompt` buried on the asset.
  if (bind.overlay != null) next.overlay = normalizeOverlay(bind.overlay);
  next.status = deriveStatus(next);
  return next;
}

/**
 * Coerce the on-image text record to { text, callouts[], reassurance }. Everything is
 * optional; returns null when nothing survives, so a wordless ad stores nothing
 * rather than an empty husk.
 *
 * ⚠️ `cta` IS STILL READ, AND IT IS READ FOR ROWS ONLY. Ads stored before 2026-09-09
 * carry the old key, which held a drawn button's label — an interactive element that
 * does not work, which Meta's Nonexistent Functionality policy prohibits. Dropping the
 * key would silently delete words the owner approved; migrating it to `reassurance`
 * replays them as fine print, which is the shape they should have had. Nothing writes
 * `cta` any more, so this branch drains as old drafts are regenerated.
 */
/**
 * Storage ceilings for on-image words. Deliberately far above any real headline: these
 * exist so a runaway paragraph cannot be stored, NOT to shape the copy. Any cap that
 * bites a normal headline is a cap that silently edits what the owner approved.
 */
export const OVERLAY_TEXT_MAX = 320;
const OVERLAY_SHORT_MAX = 120;

export function normalizeOverlay(input) {
  if (!input || typeof input !== "object") return null;
  /**
   * ⚠️ A BACKSTOP AGAINST A RUNAWAY PARAGRAPH, NOT A PRODUCT LIMIT — AND IT USED TO
   * SILENTLY REWRITE APPROVED WORDS.
   *
   * `text` was capped at 80 with a bare `.slice(0, 80)`. ownerPictureWords.js already
   * settled the policy question ("There is no length limit, and there was never a
   * reason for one" — the old 60-char zod max was removed as an unmeasured guess), but
   * this slice survived and quietly reimposed one, mid-word.
   *
   * Live 2026-09-10: an owner approved an 89-character headline. 80 characters were
   * stored, ending "You just ap". Because recoverWords returns null the moment
   * `overlay.text` exists, and a Regenerate with overlayMode "keep" replays
   * `prior.text` verbatim, the first regenerate on that ad would have DRAWN
   * "You just ap" onto the picture — words the owner never approved, from a gate
   * whose entire job is that they did.
   *
   * So: a ceiling high enough never to bite a real headline, and a cut that lands on a
   * word boundary if it ever does, because a truncated word reads as a bug while a
   * truncated phrase reads as a phrase.
   */
  const str = (v, max) => {
    const s = typeof v === "string" ? v.trim() : "";
    if (!s) return null;
    if (s.length <= max) return s;
    const cut = s.slice(0, max);
    const space = cut.lastIndexOf(" ");
    return (space > max * 0.6 ? cut.slice(0, space) : cut).trimEnd();
  };
  const text = str(input.text, OVERLAY_TEXT_MAX);
  const reassurance = str(input.reassurance, OVERLAY_SHORT_MAX) ?? str(input.cta, OVERLAY_SHORT_MAX);
  const callouts = (Array.isArray(input.callouts) ? input.callouts : [])
    .map((c) => str(c, OVERLAY_SHORT_MAX))
    .filter(Boolean)
    .slice(0, 2);
  if (!text && !reassurance && callouts.length === 0) return null;
  return { text, callouts, reassurance };
}

// The three canonical creative aspects, inlined to keep this module dependency-
// free (mirrors CREATIVE_ASPECTS in lib/ads/creative/aspectRatio.js).
const ASSET_VARIANT_KEYS = ["1:1", "4:5", "9:16"];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Coerce an asset-variant map to the canonical shape: only known aspect keys,
 * each a { asset_id (uuid), width, height } object with a valid asset_id.
 * Drops malformed entries; returns null when nothing valid survives.
 */
export function normalizeAssetVariants(input) {
  if (!input || typeof input !== "object") return null;
  const out = {};
  for (const key of ASSET_VARIANT_KEYS) {
    const v = input[key];
    const assetId = typeof v?.asset_id === "string" ? v.asset_id : null;
    if (!assetId || !UUID_RE.test(assetId)) continue;
    const w = Number(v.width);
    const h = Number(v.height);
    out[key] = {
      asset_id: assetId,
      width: Number.isFinite(w) && w > 0 ? Math.round(w) : null,
      height: Number.isFinite(h) && h > 0 ? Math.round(h) : null,
    };
  }
  return Object.keys(out).length > 0 ? out : null;
}

function firstVariantAssetId(variants) {
  if (!variants) return null;
  for (const key of ASSET_VARIANT_KEYS) {
    if (variants[key]?.asset_id) return variants[key].asset_id;
  }
  return null;
}

/**
 * Pick which box a bind targets.
 *   - explicit ad_index wins (the curate gear knows exactly which ad it's on)
 *   - else, the first non-complete box already tagged with the same angle
 *     label (so generate-all fills the right angle's open slots)
 *   - else, the first non-complete box
 * Returns the array index into `creatives` (NOT ad_index), or -1 if none.
 */
export function resolveBindTarget(creatives, { ad_index, angle } = {}) {
  if (!Array.isArray(creatives) || creatives.length === 0) return -1;
  if (Number.isInteger(ad_index)) {
    return creatives.findIndex((c) => c?.ad_index === ad_index);
  }
  const label = angle?.label ? String(angle.label).trim().toLowerCase() : null;
  if (label) {
    const angled = creatives.findIndex(
      (c) =>
        deriveStatus(c) !== "complete" &&
        c?.angle?.label &&
        String(c.angle.label).trim().toLowerCase() === label,
    );
    if (angled !== -1) return angled;
  }
  return creatives.findIndex((c) => deriveStatus(c) !== "complete");
}

// ── Seed (initial creative for a new draft) ──────────────────────────────

/**
 * Create a blank creative for a given ad index + role. Used when seeding
 * a fresh draft from the plan's intended ad count.
 */
export function makeBlankCreative({ ad_index, ad_set_role = "cold", ad_set_index = 0, landing_url = null }) {
  return {
    ad_index,
    ad_set_role,
    // Which ad set this ad belongs to — the ordinal position in the plan's
    // ad_sets[]. Defaults to 0 (the single consolidated set that holds every
    // ad by default). Retargeting and manually-added sets carry their own
    // index. Read it via getCreativeAdSetIndex, which falls back from
    // ad_set_role for older drafts that predate this field (no backfill).
    ad_set_index,
    // Creative format. Defaults to a single image; flipped to `carousel` (cards)
    // or `video` (Slice 2) when the user/Blot builds that format into this box.
    media_type: "image",
    // Carousel cards (only when media_type === "carousel"): ordered array of
    // { asset_id, headline, description, cta, landing_url }, 2–10. Empty otherwise.
    cards: [],
    // Meta's "Optimize text per person" for this one ad, when the owner has
    // ruled on it: { setting, decided_by: "user", reason }. null = they have
    // not, and the plan's setting (then the copy itself) decides.
    text_placement: null,
    angle: null,
    asset_id: null,
    landing_url: landing_url || null,
    // Meta shows the destination's domain unless this says otherwise.
    display_link: null,
    cta: null,
    copy: { primary_texts: [], headlines: [], descriptions: [] },
    // The user's own image bound to this box, when they shared one for it:
    //   { asset_id, use }  — use ∈ drop_in | like_this | seed (one-shot build), OR
    //   { asset_id, ad_ready }  — legacy multi-turn (ad_ready from the vision
    //     catalog: true → drop_in/as-is, false → seed).
    // BUILDING (resolveBoxMode) reads `use`, falling back to ad_ready, to decide
    // as_is (no Fal) / reference (recreate look) / seed (generate from it).
    // null = no user image earmarked for this box.
    provided_image: null,
    // The image prompt the OWNER approved for this ad, transferred off the
    // conversation at seed time by applyApprovedScenes (issue #8):
    //   { scene, angle_hash, approved_at, source }
    // generateOneCreative renders `scene` VERBATIM instead of art-directing a fresh
    // one. null = no approval on file, which the builder treats as an error rather
    // than an invitation to invent a picture.
    approved_scene: null,
    // Meta placement list (feed, stories, reels, marketplace, etc.) for this
    // ad. null = Advantage+ auto-placement (Meta picks based on objective +
    // asset coverage — the recommended default). An explicit array narrows
    // to only those surfaces, used when the user's assets don't cover all
    // aspect ratios.
    placements: null,
    // Per-aspect image set generated together on "Use this creative":
    //   { "1:1": { asset_id, width, height }, "4:5": {...}, "9:16": {...} }
    // asset_id above is the PRIMARY (1:1) image — kept for status, the bridge,
    // and the existing Meta push. null when the box predates multi-ratio (or the
    // feature gate is off), in which case asset_id stands alone.
    asset_variants: null,
    status: "empty",
  };
}

/**
 * Seed N blank creatives. Convenience for "create a draft for an
 * approved plan that needs M cold + N retargeting ads". Each group maps to
 * one ad set, so the group's position stamps ad_set_index (unless the group
 * carries an explicit ad_set_index).
 *
 * @param {Array<{count: number, role: string, ad_set_index?: number}>} groups
 */
export function seedCreatives(groups) {
  const creatives = [];
  let idx = 0;
  (groups || []).forEach((g, gi) => {
    const ad_set_index = Number.isInteger(g.ad_set_index) ? g.ad_set_index : gi;
    for (let i = 0; i < (g.count || 0); i++) {
      creatives.push(
        makeBlankCreative({ ad_index: idx++, ad_set_role: g.role || "cold", ad_set_index }),
      );
    }
  });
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
  if (creative.ad_set_index != null && typeof creative.ad_set_index !== "number") {
    return { valid: false, reason: "ad_set_index must be a number or null" };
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
  if (creative.asset_variants != null && typeof creative.asset_variants !== "object") {
    return { valid: false, reason: "asset_variants must be an object or null" };
  }
  if (creative.media_type != null && !MEDIA_TYPES.includes(creative.media_type)) {
    return { valid: false, reason: "media_type must be image, video, or carousel" };
  }
  if (creative.cards != null && !Array.isArray(creative.cards)) {
    return { valid: false, reason: "cards must be an array or null" };
  }
  return { valid: true, reason: null };
}
