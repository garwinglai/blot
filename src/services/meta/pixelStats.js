/**
 * Meta Pixel Event Stats via Account Insights
 * Uses account-level insights for ad-attributed counts + CPA. The pixel's own
 * /stats edge (see getPixelEventBreakdown) serves at least 28 days of hourly
 * buckets, contrary to the 7-day cap this comment used to claim.
 * Fetches ad-attributed event counts + CPA for 30d and 90d windows.
 */

import { createMetaClient } from "@/services/integrations";
import { canonicalEvent } from "@/lib/ads/plan/optimizationEventLabels";

const PIXEL_EVENT_MAP = [
  { key: "offsite_conversion.fb_pixel_purchase", label: "PURCHASE" },
  { key: "offsite_conversion.fb_pixel_add_to_cart", label: "ADD_TO_CART" },
  { key: "offsite_conversion.fb_pixel_initiate_checkout", label: "INITIATE_CHECKOUT" },
  { key: "offsite_conversion.fb_pixel_lead", label: "LEAD" },
  { key: "offsite_conversion.fb_pixel_complete_registration", label: "COMPLETE_REGISTRATION" },
  { key: "offsite_conversion.fb_pixel_view_content", label: "VIEW_CONTENT" },
  { key: "offsite_conversion.fb_pixel_search", label: "SEARCH" },
  { key: "offsite_conversion.fb_pixel_add_payment_info", label: "ADD_PAYMENT_INFO" },
];

// Imported from lib so the pixel service and the pure planning modules compare
// event names by the SAME rule. One copy, in lib. Re-exported because this
// module is where the existing callers already reach for it.
export { canonicalEvent };

/**
 * Per-event fire counts for a pixel over the last `days`, from the pixel's OWN
 * /stats edge — this counts organic + all-source events, unlike getPixelEventStats
 * (account insights) which only sees ad-attributed conversions and is therefore
 * always empty for a first-time advertiser.
 *
 * Returns a { canonicalEventName: count } map, or null when the call fails or the
 * edge is unsupported. Callers MUST treat null as "unknown" and not warn — only a
 * non-null map is a real signal. An empty {} means the pixel fired nothing in-window.
 */
export async function getPixelEventBreakdown(accessToken, pixelId, { days = 28 } = {}) {
  if (!accessToken || !pixelId) return null;
  const client = createMetaClient(accessToken);
  try {
    const startTime = Math.floor((Date.now() - days * 86400000) / 1000);
    const counts = {};
    let after = null;
    let pages = 0;

    // One row per hourly bucket, so a 28-day window is up to ~670 rows. The
    // edge defaults to 25 per page — without paging we'd only ever see the
    // first day and under-report every event.
    do {
      const params = { aggregation: "event", start_time: startTime, limit: 500 };
      if (after) params.after = after;
      const res = await client.request(`/${pixelId}/stats`, { params });
      for (const row of res?.data || []) addRowCounts(counts, row);
      after = res?.paging?.next ? res?.paging?.cursors?.after : null;
    } while (after && ++pages < 10);

    return counts;
  } catch (err) {
    console.warn("[getPixelEventBreakdown]", err.message);
    return null;
  }
}

/**
 * The same 28-day read, but keeping Meta's ORIGINAL event names.
 *
 * ⚠️ THE CANONICAL MAP THROWS AWAY THE ONLY STRING META WILL ACCEPT BACK.
 * canonicalEvent() strips to alphanumerics, so "Lead | Try Free" becomes
 * LEADTRYFREE — fine for comparing against our UPPER_SNAKE enum, useless for
 * asking Meta to optimise on it, because promoted_object.custom_event_str needs
 * the name spelled exactly as the pixel sends it. A pixel whose only conversion
 * events are custom-named therefore looked empty to every caller, and the
 * campaign optimised on a standard event that had never once fired.
 *
 * @returns {Promise<Array<{ name: string, count: number, standard: boolean }>|null>}
 *   sorted by volume, or null when the call fails (callers must read null as
 *   "unknown" and stay quiet, never as "nothing fired").
 */
export async function getPixelEventNames(accessToken, pixelId, { days = 28 } = {}) {
  if (!accessToken || !pixelId) return null;
  const client = createMetaClient(accessToken);
  try {
    const startTime = Math.floor((Date.now() - days * 86400000) / 1000);
    const counts = {};
    let after = null;
    let pages = 0;
    do {
      const params = { aggregation: "event", start_time: startTime, limit: 500 };
      if (after) params.after = after;
      const res = await client.request(`/${pixelId}/stats`, { params });
      for (const row of res?.data || []) {
        if (!Array.isArray(row?.data)) continue;
        for (const entry of row.data) {
          const name = entry?.value;
          if (!name) continue;
          counts[name] = (counts[name] || 0) + (parseInt(entry.count, 10) || 0);
        }
      }
      after = res?.paging?.next ? res?.paging?.cursors?.after : null;
    } while (after && ++pages < 10);

    return Object.entries(counts)
      .map(([name, count]) => ({ name, count, standard: STANDARD_EVENTS.has(name) }))
      .sort((a, b) => b.count - a.count);
  } catch (err) {
    console.warn("[getPixelEventNames]", err.message);
    return null;
  }
}

/**
 * Meta's own standard events. Anything else a pixel sends is a custom event,
 * which Meta will only optimise on via custom_event_type OTHER + custom_event_str
 * (verified against the live API, v23.0 — it accepts the string verbatim).
 */
export const STANDARD_EVENTS = new Set([
  "PageView", "ViewContent", "Search", "AddToCart", "AddToWishlist",
  "InitiateCheckout", "AddPaymentInfo", "Purchase", "Lead", "CompleteRegistration",
  "Contact", "CustomizeProduct", "Donate", "FindLocation", "Schedule",
  "StartTrial", "SubmitApplication", "Subscribe",
]);

/**
 * Every event a pixel fires that could plausibly BE a conversion — i.e. anything
 * except pure traffic. Deliberately generous, because this feeds the PICKER and
 * the owner knows their own site better than a keyword list does. Hiding a name
 * is what caused the original miss.
 */
export function conversionCandidates(events) {
  if (!Array.isArray(events)) return [];
  /**
   * ⚠️ ViewContent WAS IN HERE AND IS A LEGAL SALES TARGET. Meta accepts
   * VIEW_CONTENT as a Sales optimization event — it is the step-down small
   * budgets use when purchases are too rare to learn from — so hiding it meant
   * the one option a low-volume store actually needed was missing from the menu
   * it was supposed to pick from. PageView and Search stay out: neither is an
   * optimization target Blot can push.
   */
  const NOT_A_CONVERSION = new Set(["PageView", "Search"]);
  return events.filter((e) => e.count > 0 && !NOT_A_CONVERSION.has(e.name));
}

// Words that mean the same thing as each standard event we optimise for, so
// "Lead | Try Free" and "Signup - trial" both read as a lead.
const EVENT_SYNONYMS = {
  lead: ["lead", "signup", "sign up", "register", "trial", "demo", "contact", "quote", "apply", "book"],
  purchase: ["purchase", "buy", "order", "checkout complete"],
  registration: ["register", "registration", "signup", "sign up", "account", "trial"],
  "add to cart": ["add to cart", "addtocart", "cart"],
  checkout: ["checkout", "begin checkout"],
  "content view": ["view content", "viewcontent"],
};

/**
 * The subset of candidates whose NAME reads like the conversion we're after.
 *
 * ⚠️ THIS DRIVES COPY ONLY, NEVER THE PICKER. Saying "5 events look like a lead"
 * when two of them are "See Details" and "View More" is the same over-claiming
 * that a keyword match always invites — so the sentence counts only the real
 * look-alikes while the picker still offers everything.
 */
export function likelyMatches(candidates, label) {
  const words = EVENT_SYNONYMS[String(label || "").toLowerCase()] || [String(label || "").toLowerCase()];
  return (candidates || []).filter((c) => {
    const n = c.name.toLowerCase();
    return words.some((w) => w && n.includes(w));
  });
}

/**
 * Fold one /stats bucket into the running counts.
 *
 * The live edge returns buckets shaped
 *   { start_time, aggregation: "event", data: [{ value: "PageView", count: 1 }] }
 * The old parser read `row.value` as an object of event→count, which this edge
 * never returns, so the map came back empty no matter what the pixel recorded.
 * Every consumer read that as "fired nothing" and skipped its check. The object
 * form is still handled below in case Meta serves it for another aggregation.
 */
function addRowCounts(counts, row) {
  const bump = (event, n) => {
    const k = canonicalEvent(event);
    if (!k) return;
    counts[k] = (counts[k] || 0) + (parseInt(n, 10) || 0);
  };

  if (Array.isArray(row?.data)) {
    for (const entry of row.data) bump(entry?.value, entry?.count);
    return;
  }
  if (row?.value && typeof row.value === "object") {
    for (const [event, n] of Object.entries(row.value)) bump(event, n);
  }
}

function parseEvents(actions) {
  if (!actions?.length) return [];
  return PIXEL_EVENT_MAP.map(({ key, label }) => {
    const a = actions.find((x) => x.action_type === key);
    return a ? { eventType: label, count: parseInt(a.value, 10) } : null;
  }).filter(Boolean);
}

function parseCPA(costPerAction, actionType) {
  const c = costPerAction?.find((x) => x.action_type === actionType);
  return c ? Math.round(parseFloat(c.value) * 100) : null;
}

async function fetchInsights(client, adAccountId, datePreset) {
  const res = await client.request(`/${adAccountId}/insights`, {
    params: { fields: "actions,cost_per_action_type,spend", date_preset: datePreset },
  });
  return res.data?.[0] || null;
}

/**
 * Fetch pixel event stats and CPA from account-level insights.
 * @returns {{ events, purchaseCPA, totalSpend } | null}
 */
export async function getPixelEventStats(accessToken, adAccountId) {
  const client = createMetaClient(accessToken);
  try {
    const [d30, d90] = await Promise.all([
      fetchInsights(client, adAccountId, "last_30d"),
      fetchInsights(client, adAccountId, "last_90d"),
    ]);

    const events30 = parseEvents(d30?.actions);
    const events90 = parseEvents(d90?.actions);

    // Merge: use 90d as total count, overlay 30d
    const map = new Map();
    for (const e of events90) map.set(e.eventType, { eventType: e.eventType, count: e.count, last30Days: 0, last90Days: e.count });
    for (const e of events30) {
      const existing = map.get(e.eventType);
      if (existing) { existing.last30Days = e.count; }
      else { map.set(e.eventType, { eventType: e.eventType, count: e.count, last30Days: e.count, last90Days: e.count }); }
    }

    const purchaseKey = "offsite_conversion.fb_pixel_purchase";
    const cpa30 = parseCPA(d30?.cost_per_action_type, purchaseKey);
    const cpa90 = parseCPA(d90?.cost_per_action_type, purchaseKey);

    return {
      events: Array.from(map.values()),
      purchaseCPA: cpa30 || cpa90 ? { last30Days: cpa30, last90Days: cpa90 } : null,
      totalSpend: {
        last30Days: d30?.spend ? Math.round(parseFloat(d30.spend) * 100) : 0,
        last90Days: d90?.spend ? Math.round(parseFloat(d90.spend) * 100) : 0,
      },
    };
  } catch (err) {
    console.error("[PixelStats]", err.message);
    return null;
  }
}
