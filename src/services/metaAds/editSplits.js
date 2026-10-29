/**
 * An edited live ad's results, split at its latest edit: what the CURRENT words earned since
 * that edit, so the old words keep everything before it.
 *
 * Meta keeps an edited ad's id and adds the new words' results to the same lifetime totals.
 * Read whole, those totals credit the new headline with the old headline's spend. The edit
 * dates are in meta_ad_versions (syncAdVersions); this asks Meta for each edited ad's numbers
 * from that date to today, and the caller subtracts them from the lifetime totals it already
 * has to get the earlier part.
 *
 * One Meta call per EDITED ad, and none when nothing was edited, which is nearly always.
 * Best-effort: an ad whose read fails is left out and reads as before, lifetime totals.
 *
 * ⚠️ DAY GRAIN. Meta's insights take dates, not times, so the split day is the edit's UTC date
 * and that one day counts toward the new words.
 */

import { createMetaClient } from "@/services/integrations/meta";
import { rowsForUser } from "@/lib/ads/pixel/pixelIntegrationRows";
import { resultForRow } from "@/lib/ads/metrics/adResults";

/**
 * @param {Object} supabase
 * @param {string} userId
 * @param {Array} launched — loadLaunchedAds rows (each with `versions`, oldest first)
 * @param {{ accessToken?: string, today?: string }} [opts] — the token is looked up when not given
 * @returns {Promise<Map<string, { edited_at: string, since: { spend_cents: number, conversions: number },
 *   previous: object|null }>>} keyed by Meta ad id
 */
export async function loadEditSplits(supabase, userId, launched, { accessToken = null, today = null } = {}) {
  const out = new Map();
  const edited = (launched || []).filter((a) => (a.versions || []).length > 1);
  if (!edited.length) return out;
  const tokens = accessToken ? [accessToken] : await tokensFor(supabase, userId);
  if (!tokens.length) return out;
  const until = today || new Date().toISOString().slice(0, 10);

  await Promise.all(edited.map(async (ad) => {
    const editedAt = ad.versions.at(-1).shown_from;
    const since = String(editedAt).slice(0, 10);
    for (const token of tokens) {
      try {
        const res = await createMetaClient(token).request(`/${ad.meta_ad_id}`, {
          params: { fields: `campaign{objective},insights.time_range({"since":"${since}","until":"${until}"}){spend,actions}` },
        });
        const row = res?.insights?.data?.[0] || null;
        out.set(String(ad.meta_ad_id), {
          edited_at: editedAt,
          since: {
            spend_cents: row ? Math.round(parseFloat(row.spend || 0) * 100) : 0,
            conversions: row ? resultForRow(row.actions || [], res?.campaign?.objective).count : 0,
          },
          previous: ad.previous_creative || null,
        });
        return;
      } catch {
        // Next token; an ad no token can read keeps its lifetime totals.
      }
    }
  }));
  return out;
}

/** The earlier part, from the lifetime totals and the since-edit part. Never below zero. Pure. */
export function beforeEdit(lifetime, split) {
  if (!lifetime || !split) return null;
  return {
    spend_cents: Math.max(0, (lifetime.spend_cents || 0) - split.since.spend_cents),
    conversions: Math.max(0, (lifetime.conversions || 0) - split.since.conversions),
  };
}

async function tokensFor(supabase, userId) {
  try {
    const { data } = await rowsForUser(supabase, userId, "access_token, ad_account_id");
    return (data || []).filter((r) => r.ad_account_id && r.access_token).map((r) => r.access_token);
  } catch {
    return [];
  }
}
