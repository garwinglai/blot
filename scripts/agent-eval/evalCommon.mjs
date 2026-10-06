/**
 * Shared by the agent-eval scripts: dates, the campaign owner's Meta token, the eval's
 * cost so far, and the continuity a full read gets from earlier production reads.
 */

import { RealDate } from "./shiftedClock.mjs";

export const EVAL_USER = "918f4a2c-511f-40d1-ab0f-33bd5426d9b2"; // garwing@blot.dev, the dogfood account
export const BACKSTOP_DAYS = 7;

export const addDays = (iso, n) =>
  new RealDate(new RealDate(`${iso}T00:00:00Z`).getTime() + n * 86400000).toISOString().slice(0, 10);
export const daysBetween = (a, b) =>
  Math.round((new RealDate(`${b}T00:00:00Z`) - new RealDate(`${a}T00:00:00Z`)) / 86400000);

export function argParser(argv) {
  return (name, dflt = null) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 ? argv[i + 1] : dflt;
  };
}

/** The campaign's owner and their active Meta token. */
export async function ownerAndToken(admin, campaignId) {
  const { data: owners } = await admin.from("campaign_metrics_daily").select("user_id").eq("campaign_id", campaignId).limit(1);
  const ownerId = owners?.[0]?.user_id;
  const { data: integ } = await admin
    .from("user_integrations").select("access_token").eq("user_id", ownerId).eq("platform", "meta").eq("is_active", true)
    .order("connected_at", { ascending: true }).limit(1);
  const accessToken = integ?.[0]?.access_token;
  if (!ownerId || !accessToken) throw new Error("No owner or active Meta token for this campaign");
  return { ownerId, accessToken };
}

/** What the eval has spent since `isoReal`: comp rows on the dogfood account. */
export async function spentSince(admin, isoReal) {
  const { data } = await admin
    .from("credit_ledger").select("est_cost_usd").eq("user_id", EVAL_USER).eq("reason", "comp").gte("created_at", isoReal);
  return (data || []).reduce((s, r) => s + Number(r.est_cost_usd || 0), 0);
}

/** Continuity for the next full read: the replay's own production reads, newest first. */
export function continuityFrom(reads, splitRead) {
  if (!reads.length) return null;
  const newest = [...reads].reverse();
  return {
    snapshots: newest.map((r) => ({
      at: `${r.at}T14:00:00Z`,
      verdict: r.analysis.composite_health || null,
      read: splitRead(r.analysis.body || "").headline || null,
      spend_cents: r.facts?.campaign?.spend_cents ?? null,
      cpa_cents: r.facts?.economics?.cpa_cents ?? null,
      roas: r.facts?.economics?.roas ?? null,
    })),
    prior_reads: newest.slice(0, 2).map((r) => {
      const { headline, body } = splitRead(r.analysis.body || "");
      return { at: `${r.at}T14:00:00Z`, verdict: r.analysis.composite_health || null, headline, written_read: body };
    }),
    actions_taken: [],
  };
}
