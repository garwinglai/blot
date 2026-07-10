/**
 * Meta Pixel Event Stats via Account Insights
 * Uses account-level insights (not /{pixel_id}/stats which caps at 7 days).
 * Fetches ad-attributed event counts + CPA for 30d and 90d windows.
 */

import { createMetaClient } from "@/services/integrations";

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

// Standard pixel event names come back PascalCase from /stats ("Purchase",
// "AddToCart"), while our optimization_event is UPPER_SNAKE ("PURCHASE",
// "ADD_TO_CART"). Normalize both to an alnum-uppercase key so they compare.
export function canonicalEvent(name) {
  return String(name || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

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
    const res = await client.request(`/${pixelId}/stats`, {
      params: { aggregation: "event", start_time: startTime },
    });
    const rows = res?.data || [];
    const counts = {};
    for (const row of rows) {
      const value = row?.value || {};
      for (const [event, n] of Object.entries(value)) {
        const k = canonicalEvent(event);
        counts[k] = (counts[k] || 0) + (parseInt(n, 10) || 0);
      }
    }
    return counts;
  } catch (err) {
    console.warn("[getPixelEventBreakdown]", err.message);
    return null;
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
