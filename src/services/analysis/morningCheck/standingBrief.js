/**
 * The standing brief: what the last full read concluded, handed to every morning
 * check until the next full read replaces it.
 *
 * It carries the read's conclusions AND the numbers it judged on. The numbers are
 * what let a check catch slow drift: twelve days of a 3% daily rise never looks
 * alarming against yesterday, and looks like +40% against the brief.
 */

import { splitRead } from "../onDemand/reason";

/** Keep an entity's flat number/string fields, drop nested detail. Enough to compare against. */
function flat(obj) {
  if (!obj || typeof obj !== "object") return null;
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v == null) continue;
    if (typeof v === "number" || typeof v === "boolean") out[k] = v;
    else if (typeof v === "string" && v.length <= 120) out[k] = v;
  }
  return out;
}

/**
 * @param {object} read  { analysis, facts, at } from a full read (analyzeCampaign replay result + its date)
 * @returns {object} the brief, JSON-serialisable
 */
export function buildStandingBrief({ analysis, facts, at }) {
  const { headline, body } = splitRead(analysis?.body || "");
  return {
    read_on: at,
    verdict: analysis?.composite_health || null,
    headline: headline || null,
    written_read: body || "",
    recommendations: (analysis?.recommendations || []).map((r) => ({
      title: r.title,
      action: r.action_type,
      target: r.target_ref,
      urgency: r.urgency,
      why: r.why,
    })),
    open_checks: (analysis?.advisories || []).map((a) => ({ title: a.title, why: a.why, monitor: a.monitor })),
    plan_status: analysis?.plan_update
      ? {
          thesis: analysis.plan_update.thesis_status,
          phase: analysis.plan_update.phase,
          decided: analysis.plan_update.decided,
          watching_for: analysis.plan_update.watching_for,
        }
      : null,
    numbers_judged_on: {
      campaign: flat(facts?.campaign),
      lifetime: flat(facts?.snapshots?.lifetime),
      recent_window: flat(facts?.snapshots?.window),
      ad_sets: (facts?.ad_sets || []).map(flat).filter(Boolean),
      ads: (facts?.ads || []).map(flat).filter(Boolean),
    },
  };
}
