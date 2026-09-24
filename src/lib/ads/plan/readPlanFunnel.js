/**
 * What the budget is projected to buy, stage by stage down the customer journey.
 *
 * ⚠️ THE STAGES AND THEIR NAMES COME FROM `OBJECTIVE_PROFILES`, THE SAME TEMPLATE THE ANALYSIS
 * USES. The plan's projected funnel and the report's actual funnel are the same four questions
 * asked before and after the money is spent, so they have to carry the same row names in the
 * same order — otherwise "Reach your page" in the plan and "Landing page views" in the report
 * are the same number that cannot be compared by eye. These are Meta's own words too, which is
 * what the owner sees in Ads Manager.
 *
 * ⚠️ THE RESULT COUNT IS THE COMMITMENT'S, NOT THE BANDS' PRODUCT, AND THE DIFFERENCE IS REAL.
 * Multiplying the bands' own point estimates through (83,333 impressions x 1.2% x 70% x 4%)
 * gives 28 results on live plan 5e859abc, while the same plan's commitment promises 15 at
 * $94.12 on $1,500. Two estimators, computed at different moments, never reconciled. Drawing
 * the bands' answer here would put a funnel ending in 28 directly under a goal section saying
 * 15, on one page, which is the exact failure this codebase keeps writing rules against.
 *
 * So the commitment wins — it is the plan's own promise and what `readPlanGoal` states — and
 * the last rate is DERIVED from it rather than quoted from the band, so the arithmetic on
 * screen closes: 15 of 700 really is 2.1%, and the band beside it says whether that is normal.
 *
 * Pure. Its whole import chain is pure too, which is load-bearing: this is read by a client
 * component, and a server module four hops down is what broke the build twice on 2026-09-23.
 */

import { OBJECTIVE_PROFILES } from "@/services/analysis/onDemand/objectiveProfiles";
import { normalizeToBlotObjective } from "@/lib/ads/business/objectiveMapping";
import { readPlanGoal } from "./readPlanGoal";

/** A profile stage's key, to the metric the plan's bands store its rate under. */
const BAND_FOR_STAGE = {
  clicks: "click",
  landing_page_views: "lpv",
  add_to_carts: "atc",
  initiate_checkouts: "ic_per_atc",
  purchases: "purchase",
  leads: "signup",
  installs: "install",
};

const num = (n) => (typeof n === "number" && Number.isFinite(n) ? n : null);
const pos = (n) => { const v = num(n); return v != null && v > 0 ? v : null; };
const trim = (n) => String(Math.round(n * 10) / 10);
const bandLabel = (b) => (b && num(b.low) != null && num(b.high) != null ? `${trim(b.low)}% to ${trim(b.high)}%` : null);

/**
 * @param {Object} planData
 * @returns {{rows: Array}|null} null without the impressions or the results to span
 */
export function readPlanFunnel(planData) {
  const rows = Array.isArray(planData?.hypothesis?.expected_bands) ? planData.hypothesis.expected_bands : [];
  const bands = new Map(rows.filter((b) => b?.metric).map((b) => [b.metric, b]));

  const impressions = pos(bands.get("impression")?.point);
  const goal = readPlanGoal(planData);
  const results = pos(goal?.expectedResults);
  if (!impressions || !results) return null;

  const profile = profileFor(planData);
  const stages = Array.isArray(profile?.stages) ? profile.stages : [];
  if (stages.length < 2) return null;

  const out = [{ key: stages[0].key, label: stages[0].label, count: impressions, of: null, band: null }];
  let running = impressions;
  let carriedFrom = stages[0].label;

  // Every middle stage we can actually price. A stage with no band is SKIPPED rather than
  // guessed: a sales plan carries impression, click, lpv and purchase bands but rarely an
  // add-to-cart one, and inventing that rung would put a made-up number between two real ones.
  for (const st of stages.slice(1, -1)) {
    const rate = pos(bands.get(BAND_FOR_STAGE[st.key])?.point);
    if (!rate) continue;
    running = Math.round(running * (rate / 100));
    out.push({
      key: st.key,
      label: st.label,
      count: running,
      of: `${trim(rate)}% of ${carriedFrom.toLowerCase()}`,
      band: bandLabel(bands.get(BAND_FOR_STAGE[st.key])),
    });
    carriedFrom = st.label;
  }

  const last = stages[stages.length - 1];
  out.push({
    key: last.key,
    label: last.label,
    count: results,
    of: `${trim((results / running) * 100)}% of ${carriedFrom.toLowerCase()}`,
    band: bandLabel(bands.get(BAND_FOR_STAGE[last.key])),
    isResult: true,
  });

  return { rows: out };
}

/** The objective's stage template, defaulting to the conversion shape we can always draw. */
function profileFor(planData) {
  const key = String(normalizeToBlotObjective(
    planData?.objective || planData?.campaigns?.[0]?.objective,
  ) || "").toLowerCase();
  return OBJECTIVE_PROFILES[key] || OBJECTIVE_PROFILES.leads;
}
