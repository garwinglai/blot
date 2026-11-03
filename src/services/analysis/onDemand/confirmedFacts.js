/**
 * Confirmed facts + ledger continuity — the read-back side of the analysis ledger.
 *
 * Two jobs:
 *  1. loadConfirmedFacts: pull the owner's answered DURABLE FACTS (a lead-to-sale
 *     close rate, a true AOV) so resolveBusinessContext can fold them into the
 *     economics math — turning "cost per lead" into "cost per real customer".
 *  2. buildLedgerContinuity: turn the run's RESOLVED ledger rows into the
 *     CONTINUITY lists the analyzer reads, so it never re-asks an answered question,
 *     keeps monitoring a completed manual task, and respects a dismissed check.
 *
 * Both are best-effort: any failure returns empty, so an analysis never breaks on
 * the ledger read.
 */

import { daysSince } from "@/lib/utils/dateFormat";
import { customerValueFor } from "@/lib/ads/business/resolveRevenuePerOrder";

/**
 * The close rate and what a customer is worth, saved on the product (2026-11-03), in the same shape
 * as a confirmed fact so the economics read them like an owner's answer. Scope "product" says where
 * they came from. The rate is a ratio here, as `lead_close_rate` facts are. Pure.
 */
export function productFacts(product) {
  const out = {};
  const rate = Number(product?.close_rate_pct);
  if (rate > 0 && rate <= 100) out.lead_close_rate = { title: "close rate saved on the product", value: rate / 100, unit: "ratio", scope: "product", at: null };
  const value = customerValueFor(product);
  if (value) out.customer_value_cents = { title: "value per customer saved on the product", value, unit: "dollars", scope: "product", at: null };
  return out;
}

/**
 * Latest durable fact per key for this campaign. Campaign-scoped facts win over
 * business-scoped (user-wide) ones; within a scope, the newest row wins.
 * @returns {Promise<{ byKey: Record<string, {value:number, unit:string, scope:string, at:string, title:string}>, list: Array }>}
 */
export async function loadConfirmedFacts(adminClient, userId, metaCampaignId) {
  const empty = { byKey: {}, list: [] };
  if (!userId) return empty;
  try {
    // Durable facts either belong to THIS campaign (campaign scope) or apply user-wide
    // (business scope, e.g. a close rate that spans every lead campaign). Without a campaign
    // id we can still use business-scope facts.
    let query = adminClient
      .from("analysis_ledger")
      .select("title, detail, signal_data, fact_key, fact_value, fact_unit, fact_scope, campaign_id, resolved_at, created_at")
      .eq("user_id", userId)
      .eq("is_durable_fact", true)
      .in("status", ["answered", "completed"])
      .not("fact_key", "is", null);
    query = metaCampaignId
      ? query.or(`campaign_id.eq.${metaCampaignId},fact_scope.eq.business`)
      : query.eq("fact_scope", "business");
    const { data, error } = await query
      .order("resolved_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });
    if (error || !data?.length) return empty;

    const byKey = {};
    for (const r of data) {
      if (r.fact_value == null) continue;
      const prev = byKey[r.fact_key];
      const isCampaign = r.fact_scope === "campaign" && r.campaign_id === metaCampaignId;
      // First row per key wins (already newest-first); a campaign-scoped value
      // overrides an earlier-picked business-scoped one for the same key.
      if (!prev) {
        byKey[r.fact_key] = fact(r);
      } else if (isCampaign && prev.scope !== "campaign") {
        byKey[r.fact_key] = fact(r);
      }
    }
    return { byKey, list: Object.values(byKey) };
  } catch (err) {
    console.warn("[confirmedFacts] loadConfirmedFacts failed:", err.message);
    return empty;
  }
}

function fact(r) {
  return {
    title: r.title || r.fact_key,
    value: Number(r.fact_value),
    unit: r.fact_unit || null,
    scope: r.fact_scope || "campaign",
    at: r.resolved_at || r.created_at || null,
    // What Blot said when it asked, and the answer it recommended (0/absent = none). A goal the
    // owner set by accepting Blot's suggestion rests on Blot's reason; one they typed is theirs.
    why: r.detail || null,
    suggested: Number(r.signal_data?.suggested_value) > 0 ? Number(r.signal_data.suggested_value) : null,
  };
}

/**
 * Turn resolved ledger rows into the analyzer's CONTINUITY lists. Answered questions
 * become known facts (never re-ask), completed manual tasks carry a monitor note
 * (judge the trend since), dismissed checks mirror declined_moves.
 * @param {Array} rows  resolved analysis_ledger rows for this campaign
 * @param {number} nowMs
 */
export function buildLedgerContinuity(rows = [], nowMs = Date.now()) {
  const confirmed_facts = [];
  const completed_tasks = [];
  const declined_checks = [];
  for (const r of rows) {
    const days_since = daysSince(r.resolved_at || r.created_at, nowMs);
    if (r.status === "answered") {
      // Render money in dollars ($250, not "25000 cents") and a rate as a fraction, so the analyzer
      // reads the fact in human units. fact_value for money is stored in cents.
      const a = r.fact_value != null
        ? r.fact_unit === "cents"
          ? `$${(Number(r.fact_value) / 100).toFixed(2).replace(/\.00$/, "")}`
          : r.fact_unit === "ratio"
            ? `${r.fact_value} (ratio)`
            : String(r.fact_value)
        : (r.answer_text || null);
      confirmed_facts.push({ q: r.title, a, ...(r.fact_key ? { fact_key: r.fact_key } : {}), days_since });
    } else if (r.status === "completed") {
      completed_tasks.push({ task: r.title, monitor: r.monitor_note || r.signal_data?.monitor || null, days_since });
    } else if (r.status === "dismissed") {
      declined_checks.push({ item: r.title, days_since });
    }
  }
  return { confirmed_facts, completed_tasks, declined_checks };
}
