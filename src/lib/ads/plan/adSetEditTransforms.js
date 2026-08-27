/**
 * Per-ad-set edit builders — produce the `plan_data` update partial that
 * `PATCH /api/plans/[id]` deep-merges (which overwrites arrays wholesale, so
 * each builder returns the FULL modified ad-set container).
 *
 * Unlike planEditTransforms' fanOutAdSets (which changes EVERY ad set), these
 * change ONE ad set by index — that's what lets a single campaign mix an Instant
 * Form ad set with a website ad set. The plan-level lead_conversion_location is
 * left alone (it's only the default; per-ad-set conversion_location wins).
 *
 * See BLOT-AD-SETS-PAGE-PLAN.md.
 */

import { getAdSets, adSetContainerPartial } from "./adSetAccessors";
import { CLEARED_ON_EVENT_CHANGE } from "./optimizationEventLabels";
import { preservedLeadsEvent } from "./resolveOptimization";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { intentToPlanGeo } from "./planEditTransforms";
import { ATTRIBUTION_DEFAULT } from "./attributionPresets";
import { buildAdSetName } from "./naming";

/** Even budget re-split across N ad sets (remainder to the first), as pct. */
function evenSplit(n) {
  if (n <= 0) return [];
  const base = Math.floor(100 / n);
  const out = Array(n).fill(base);
  out[0] += 100 - base * n;
  return out;
}

function withEvenSplit(adSets) {
  const pcts = evenSplit(adSets.length);
  return adSets.map((a, i) => ({ ...a, budget_split_pct: pcts[i] }));
}

/** Valid Meta conversion events for a SALES (OFFSITE_CONVERSIONS) ad set. */
const SALES_CONVERSION_EVENTS = new Set(["PURCHASE", "INITIATE_CHECKOUT", "ADD_TO_CART", "VIEW_CONTENT"]);

/**
 * Set ONE ad set's conversion location. Mirrors buildDestinationUpdate's field
 * mapping (optimization_goal / destination_type / promoted_object) so an edit
 * produces the same shapes the builder + push resolver expect — but only for the
 * ad set at `index`. WEBSITE also stamps the ad set's landing_url.
 *
 * Instant Form vs website-lead-form is a LEADS concept: only a LEADS campaign
 * fires the LEAD event. For a SALES / upper-funnel campaign the destination is
 * always the website and the conversion event must stay the objective's own
 * (never LEAD), or Meta rejects the push. So for non-LEADS objectives this only
 * (re)confirms a WEBSITE destination with the plan's sales event.
 */
export function buildAdSetDestinationUpdate(planData, index, location, landingUrl = null) {
  // objective arrives as Blot short ("LEADS") OR Meta long ("OUTCOME_LEADS")
  // depending on how the plan was built — normalize so both read as leads.
  const isLeads = normalizeToBlotObjective(planData?.objective) === "LEADS";
  const pixelId = planData?.pixel_id || null;

  // Non-LEADS: destination is the website, conversion event stays the sales
  // event. Never write LEAD (that's what broke the SALES push).
  if (!isLeads) {
    const salesEvent = SALES_CONVERSION_EVENTS.has(planData?.optimization_event)
      ? planData.optimization_event
      : "PURCHASE";
    const next = getAdSets(planData).map((a, i) => {
      if (i !== index) return a;
      return {
        ...a,
        conversion_location: "WEBSITE",
        optimization_goal: "OFFSITE_CONVERSIONS",
        optimization_event: salesEvent,
        destination_type: "WEBSITE",
        promoted_object: { pixel_id: pixelId, custom_event_type: salesEvent, page_id: null, application_id: null, object_store_url: null },
        landing_url: landingUrl || a.landing_url || null,
      };
    });
    return adSetContainerPartial(planData, next);
  }

  const loc = location === "WEBSITE" ? "WEBSITE" : "INSTANT_FORM";
  const optimization_goal = loc === "WEBSITE" ? "OFFSITE_CONVERSIONS" : "LEAD_GENERATION";
  const destination_type = loc === "WEBSITE" ? "WEBSITE" : "ON_AD";

  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const prev = a.promoted_object || {};
    // Switching conversion location must not silently retarget the campaign.
    // A signup campaign optimizing on CompleteRegistration that gets flipped
    // to Instant Form and back should come back on CompleteRegistration, not
    // be quietly downgraded to a generic form-fill LEAD.
    const event = preservedLeadsEvent(a);
    const promoted_object =
      loc === "WEBSITE"
        ? { pixel_id: pixelId, custom_event_type: event, page_id: null, application_id: null, object_store_url: null }
        : { pixel_id: null, custom_event_type: null, page_id: prev.page_id || null, application_id: null, object_store_url: null };
    return {
      ...a,
      conversion_location: loc,
      optimization_goal, optimization_event: event, destination_type, promoted_object,
      ...(loc === "WEBSITE" ? { landing_url: landingUrl || a.landing_url || null } : {}),
    };
  });
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's conversion / optimization event. Meta keeps this per ad set,
 * so only the target ad set changes — siblings keep their own event (buildSalesPlan
 * can cascade PURCHASE on the main set and a shallower event on a thin one).
 */
export function buildAdSetOptimizationEventUpdate(planData, index, event) {
  const next = getAdSets(planData).map((a, i) =>
    i === index ? { ...a, optimization_event: event, optimization_custom_event: null } : a
  );
  return {
    ...adSetContainerPartial(planData, next),
    /**
     * ⚠️ THE REVIEW CONFIRMATION DIES WITH THE EVENT IT WAS MADE ABOUT. It
     * survived this edit, so an owner could confirm "count Lead | Try Free as a
     * lead" at Review, come back here and switch the ad set to purchases, and
     * the gate stayed green — still pointing Meta at a signup button as the
     * definition of a sale. Only the objective change cleared it; the narrower
     * edit, which changes exactly the thing the answer was about, did not.
     */
    ...CLEARED_ON_EVENT_CHANGE,
  };
}

/**
 * Rename ONE ad set — stores `name_override` (which buildAdSetName reads first,
 * so it wins over the derived {Audience} | {Geo} name). Also mirrors to `name`
 * so the Meta push name matches. Blank clears the override back to the derived
 * name.
 */
export function buildAdSetNameUpdate(planData, index, name) {
  const clean = typeof name === "string" ? name.trim() : "";
  const next = getAdSets(planData).map((a, i) =>
    i === index ? { ...a, name_override: clean || null, name: clean || a.name } : a
  );
  return adSetContainerPartial(planData, next);
}

/** Set ONE website ad set's landing URL (no destination change). */
export function buildAdSetLandingUrlUpdate(planData, index, landingUrl) {
  const next = getAdSets(planData).map((a, i) => (i === index ? { ...a, landing_url: landingUrl || null } : a));
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's audience (per-ad-set twin of buildAudienceUpdate). Advantage+
 * hands targeting to Meta (flag only); detailed targeting is a hard age range +
 * gender. Written flat (age_min/age_max/genders) to match the push + display read.
 * genders: [] = all, [1] = men, [2] = women. Mirrors the plan-level normalization.
 */
export function buildAdSetAudienceUpdate(planData, index, { advantage, ageMin, ageMax, genders } = {}) {
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const t = a?.targeting || {};
    if (advantage !== false) {
      return { ...a, targeting: { ...t, advantage_audience: true } };
    }
    const lo = Math.min(65, Math.max(13, Math.round(Number(ageMin) || 18)));
    const hi = Math.min(65, Math.max(lo, Math.round(Number(ageMax) || 65)));
    const g = Array.isArray(genders) ? genders.filter((x) => x === 1 || x === 2) : [];
    return { ...a, targeting: { ...t, advantage_audience: false, age_min: lo, age_max: hi, genders: g } };
  });
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's geographic region (per-ad-set twin of buildGeoUpdate). Writes
 * BOTH the flat keys and the nested geo_locations so the display readers + push
 * agree. `intent` is the RegionPicker selection ({ type, ... , address? }).
 */
export function buildAdSetGeoUpdate(planData, index, intent) {
  const geo = intentToPlanGeo(intent);
  const localAddress = intent?.type === "local" ? intent.address || null : null;
  const flat = {
    countries: geo.countries || [],
    regions: geo.regions || [],
    custom_locations: geo.custom_locations || [],
  };
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const t = a?.targeting || {};
    return {
      ...a,
      targeting: {
        ...t,
        ...flat,
        geo_locations: { ...flat },
        // Choosing a region RESOLVES the location — see applyGeoFull. Without
        // this the flag survives the edit and the launch gate keeps refusing.
        geo_unresolved: false,
        local_address: flat.custom_locations.length ? localAddress : null,
      },
    };
  });
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's daily budget (cents). Only meaningful under ad-set budgets
 * (ABO) — with a campaign budget (CBO) Meta distributes automatically, so the UI
 * gates editing. budget_cents wins at push over budget_split_pct; we leave the
 * split in place so a lifetime campaign's per-ad-set share is untouched.
 */
export function buildAdSetBudgetUpdate(planData, index, dailyCents) {
  const cents = Math.max(0, Math.round(Number(dailyCents) || 0));
  const next = getAdSets(planData).map((a, i) => (i === index ? { ...a, budget_cents: cents } : a));
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's custom audiences — include (target) + exclude. Both are
 * stored as `[{ id }]` on the ad set's targeting, matching the shape push reads
 * (custom_audiences / excluded_custom_audiences). `include` and `exclude` are
 * arrays of Meta audience IDs; the caller keeps them disjoint (Meta rejects an
 * id in both). Empty arrays clear that side.
 */
export function buildAdSetCustomAudiencesUpdate(planData, index, { include = [], exclude = [] } = {}) {
  const toRefs = (ids) => [...new Set((Array.isArray(ids) ? ids : []).filter(Boolean).map(String))].map((id) => ({ id }));
  const inc = toRefs(include);
  const exc = toRefs(exclude);
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const t = a?.targeting || {};
    return { ...a, targeting: { ...t, custom_audiences: inc, excluded_custom_audiences: exc } };
  });
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's detailed-targeting interests. Stored as [{ id, name }] on the
 * ad set's targeting (the shape push reads + Meta needs back). Deduped by id;
 * name is required so push can send it and the chip can render. Empty clears.
 */
/** Sanitize a raw interests list into Meta-shaped {id, name} rows, deduped. */
function cleanInterests(interests) {
  const seen = new Set();
  return (Array.isArray(interests) ? interests : [])
    .map((i) => ({ id: String(i?.id ?? ""), name: i?.name || "" }))
    .filter((i) => {
      if (!i.id || !i.name || seen.has(i.id)) return false;
      seen.add(i.id);
      return true;
    });
}

export function buildAdSetInterestsUpdate(planData, index, interests) {
  const clean = cleanInterests(interests);
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const t = a?.targeting || {};
    return { ...a, targeting: { ...t, interests: clean } };
  });
  return adSetContainerPartial(planData, next);
}

/** Valid Meta ad platforms for manual placement. Order = display order. */
export const PLACEMENT_PLATFORMS = ["facebook", "instagram", "audience_network", "messenger"];

/**
 * Position options per platform (Meta's *_positions field values). Order =
 * display order. This is a curated common subset — enough to hand-pick where an
 * ad shows within a platform, without surfacing every rare Meta position. An ad
 * set that keeps ALL of a platform's positions is stored as "no positions"
 * (omitted at push), which tells Meta to use every valid one.
 */
export const PLACEMENT_POSITIONS = {
  facebook: [
    { key: "feed", label: "Feed" },
    { key: "facebook_reels", label: "Reels" },
    { key: "story", label: "Stories" },
    { key: "video_feeds", label: "Video feeds" },
    { key: "marketplace", label: "Marketplace" },
    { key: "instream_video", label: "In-stream video" },
    { key: "search", label: "Search results" },
    { key: "right_hand_column", label: "Right column" },
  ],
  instagram: [
    { key: "stream", label: "Feed" },
    { key: "reels", label: "Reels" },
    { key: "story", label: "Stories" },
    { key: "explore", label: "Explore" },
    { key: "profile_feed", label: "Profile feed" },
  ],
  audience_network: [
    { key: "classic", label: "Native, banner & interstitial" },
    { key: "rewarded_video", label: "Rewarded video" },
  ],
  messenger: [
    { key: "messenger_home", label: "Inbox" },
    { key: "story", label: "Stories" },
  ],
};

/** The four Meta targeting keys that carry position restrictions. */
const POSITION_KEYS = PLACEMENT_PLATFORMS.map((p) => `${p}_positions`);

/**
 * Set ONE ad set's placements. Advantage+ (automatic) = no publisher_platforms,
 * which is how push signals "let Meta deliver everywhere" — so automatic stores
 * an empty array (push guards on length) and clears any stale position keys.
 * Manual stores the chosen platforms; `positions` optionally narrows within a
 * platform. A platform kept at its full position set (or empty) stores no
 * position key, letting Meta use every valid one — only a strict subset is
 * persisted. Invalid platform / position names are dropped.
 */
export function buildAdSetPlacementsUpdate(planData, index, { automatic, platforms, positions } = {}) {
  const picked = automatic
    ? []
    : [...new Set((Array.isArray(platforms) ? platforms : []).filter((p) => PLACEMENT_PLATFORMS.includes(p)))];
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    const t = { ...(a?.targeting || {}) };
    // Rebuild placement fields from scratch so deselecting a platform or
    // widening back to Advantage+ can never leave a stale position key behind.
    for (const key of POSITION_KEYS) delete t[key];
    t.publisher_platforms = picked;
    if (!automatic) {
      for (const p of picked) {
        const all = PLACEMENT_POSITIONS[p].map((o) => o.key);
        const sel = [...new Set((positions?.[p] || []).filter((k) => all.includes(k)))];
        // Persist only a strict subset — full or empty means "all positions".
        if (sel.length && sel.length < all.length) t[`${p}_positions`] = sel;
      }
    }
    return { ...a, targeting: t };
  });
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's languages (Meta locales). Stored as [{ key, name }] — push
 * sends the numeric keys. Empty = all languages (Meta's default). Dedups by key,
 * drops entries missing a numeric key.
 */
export function buildAdSetLanguagesUpdate(planData, index, locales) {
  const clean = [];
  const seen = new Set();
  for (const l of Array.isArray(locales) ? locales : []) {
    const key = Number(l?.key);
    if (!Number.isFinite(key) || seen.has(key)) continue;
    seen.add(key);
    clean.push({ key, name: l?.name ? String(l.name) : String(key) });
  }
  const next = getAdSets(planData).map((a, i) => {
    if (i !== index) return a;
    return { ...a, targeting: { ...(a?.targeting || {}), locales: clean } };
  });
  return adSetContainerPartial(planData, next);
}

/**
 * Set ONE ad set's attribution window (preset key, e.g. "7d_click_1d_view").
 * The default key clears the stored value (unset = Meta's default at push, which
 * IS 7-day click / 1-day view). Only meaningful on a conversion ad set.
 */
export function buildAdSetAttributionUpdate(planData, index, presetKey) {
  const value = presetKey && presetKey !== ATTRIBUTION_DEFAULT ? presetKey : null;
  const next = getAdSets(planData).map((a, i) => (i === index ? { ...a, attribution_window: value } : a));
  return adSetContainerPartial(planData, next);
}

/** Day labels by Meta's adset_schedule index (0 = Sunday … 6 = Saturday). */
export const DAYPART_DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Set ONE ad set's ad schedule (dayparting) — a single day + hour window, e.g.
 * "Mon–Fri, 8am–11pm". Stored as { days:[0-6], start_hour, end_hour }; null =
 * runs all the time (Meta's default, no adset_schedule sent). Meta only honors
 * this on a LIFETIME budget, which the editor enforces. An empty day list or a
 * non-positive window clears it back to 24/7.
 */
export function buildAdSetDaypartingUpdate(planData, index, window) {
  const clean = normalizeDaypart(window);
  const next = getAdSets(planData).map((a, i) => (i === index ? { ...a, dayparting: clean } : a));
  return adSetContainerPartial(planData, next);
}

function normalizeDaypart(w) {
  if (!w) return null;
  const days = [...new Set((Array.isArray(w.days) ? w.days : []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort((a, b) => a - b);
  const startHour = Math.min(Math.max(Math.round(Number(w.startHour) || 0), 0), 23);
  const endHour = Math.min(Math.max(Math.round(Number(w.endHour) || 0), 1), 24);
  if (!days.length || endHour <= startHour) return null; // invalid → 24/7
  return { days, start_hour: startHour, end_hour: endHour };
}

/**
 * A fresh BROAD audience derived from a base ad set's targeting: keeps what's
 * campaign-level (geo, languages, placements) and resets the AUDIENCE to broad
 * Advantage+ — dropping the base set's interests, custom audiences, and any
 * age/gender narrowing. This is why a newly-added set doesn't just duplicate the
 * last set (e.g. "Interest: Pets") — it's a clean slate the user (or Blot's
 * follow-up) refines. Interests are picked in the UI (real Meta IDs), never here.
 */
function broadTargetingFrom(t = {}) {
  const next = { advantage_audience: true };
  const carry = ["countries", "regions", "custom_locations", "geo_locations", "local_address", "locales", "publisher_platforms"];
  for (const k of carry) if (t[k] !== undefined) next[k] = t[k];
  for (const p of PLACEMENT_PLATFORMS) {
    const key = `${p}_positions`;
    if (t[key] !== undefined) next[key] = t[key];
  }
  return next;
}

/**
 * Add a new ad set (convention name + fresh local id), re-split budget evenly.
 * The new set starts BROAD — geo/placements carry over from the last set, but
 * the audience resets (no inherited interests), so sets stay differentiated
 * instead of cloning "Interest: Pets" down the list. `config` lets a caller
 * (e.g. a Blot-proposed plan edit) set the role (prospecting vs retargeting →
 * different name) and a plain-language targeting note shown as the rationale.
 */
export function buildAddAdSet(planData, config = {}) {
  const adSets = getAdSets(planData);
  const base = adSets[adSets.length - 1] || {};
  const n = adSets.length + 1;
  // Start broad (inherits geo/placements, resets audience). If the caller passes
  // resolved interests (Blot picked them in chat), seed them onto the set and
  // drop Advantage+ audience expansion so the interests actually bound delivery.
  const targeting = broadTargetingFrom(base.targeting);
  const interests = cleanInterests(config?.interests);
  if (interests.length) {
    targeting.interests = interests;
    targeting.advantage_audience = false;
  }
  const copy = {
    ...base,
    role: config?.role || "prospecting",
    ad_set_id_local: `local_adset_${n}`,
    name_override: null, // a fresh ad set names itself, never inherits the parent's rename
    lead_form_id: null, // a fresh ad set picks its own form / destination
    lead_form_name: null,
    targeting,
    targeting_rationale: config?.audience_note || null, // never inherit the base set's rationale
  };
  // Name by convention ({Audience} | {Geo}) rather than a bare ordinal, so the
  // stored name reads like a media buyer's and the Meta push name follows suit.
  copy.name = buildAdSetName(copy, { planData });
  return adSetContainerPartial(planData, withEvenSplit([...adSets, copy]));
}

/** Remove the ad set at `index`, re-split budget across the rest. Never removes the last one. */
export function buildRemoveAdSet(planData, index) {
  const adSets = getAdSets(planData);
  if (adSets.length <= 1) return {}; // keep at least one ad set
  const next = adSets.filter((_, i) => i !== index);
  return adSetContainerPartial(planData, withEvenSplit(next));
}

/**
 * Reduce the campaign to `targetCount` ad sets by dropping the trailing sets
 * (retention is built last, so this removes it first) and re-splitting budget.
 * Reduction-only — a request to grow the count is a no-op here, because adding a
 * set needs its own ads (that runs through the add_ad_set flow, not this).
 */
export function buildSetAdSetCount(planData, targetCount) {
  const adSets = getAdSets(planData);
  const target = Math.max(1, Number(targetCount) || 0);
  if (!target || target >= adSets.length) return {};
  return adSetContainerPartial(planData, withEvenSplit(adSets.slice(0, target)));
}

// Re-exported from adSetAccessors, which owns the shape knowledge.
export { adSetContainerPartial };
