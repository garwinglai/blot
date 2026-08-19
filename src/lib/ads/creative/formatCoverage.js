/**
 * What creative formats this product has already been tested in.
 *
 * ## Why this exists
 *
 * Blot is supposed to decide format the way a strategist would — "you have run
 * three statics on the design angle and no video at all, so test one UGC clip
 * against your best static". It could not, because nothing told it what had
 * already been tried. `product_learnings` records winning and losing ANGLES but
 * says nothing about format, so every campaign started from a blank slate and
 * silently defaulted to static.
 *
 * ## Why it is DERIVED rather than stored
 *
 * The answer already exists in the plans: each cohort creative carries its own
 * `media_type` (falling back to the angle's `recommended_format`), and the plan
 * names the product. Adding a coverage column would mean a schema change plus a
 * second source of truth that can drift from what was actually built. Reading the
 * plans cannot drift — it IS what was built.
 *
 * ## Drafted is not tested
 *
 * A plan that never reached Meta proves nothing about what works, so the two are
 * counted separately. Blot needs to be able to say "you drafted a video and never
 * launched it", which is a different conversation from "video didn't work".
 */

import { AVAILABLE_AD_FORMATS } from "./videoAdsEnabled";

// Every format that HAS a history, independent of what can be built today — a video
// that already ran is a fact about this product, not an option on a menu.
const FORMATS = ["image", "video", "carousel"];

// Statuses that mean the ads reached Meta. Anything else is a draft on our side.
// Kept as a set rather than a status-taxonomy import so a new planning-side status
// degrades to "drafted" instead of being miscounted as a real test.
const REACHED_META = new Set(["live", "paused", "in_meta_drafts", "completed"]);

/**
 * @param {Object} supabase — user-scoped client
 * @param {string} userId
 * @param {string} productId
 * @returns {Promise<{
 *   tested: Object<string, number>, drafted: Object<string, number>,
 *   angles: Array<{label: string, format: string, reachedMeta: boolean}>,
 *   campaigns: number, untriedFormats: string[]
 * }|null>}
 */
export async function readFormatCoverage(supabase, userId, productId) {
  if (!supabase || !userId || !productId) return null;
  try {
    const { data: plans, error } = await supabase
      .from("campaign_plans")
      .select("id, status, plan_data")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(40);
    if (error) {
      console.error("[formatCoverage] read failed:", error);
      return null;
    }

    // Only this product's plans, then their cohorts in ONE follow-up query.
    // ⚠️ Two queries rather than a PostgREST embed: `creative_cohort_drafts` has no
    // foreign key to `campaign_plans`, so `campaign_plans(creative_cohort_drafts(...))`
    // cannot resolve the relationship and errors — which this function's catch would
    // have swallowed into a silent null.
    const mine = (plans || []).filter((p) => p?.plan_data?.product_focus?.product_id === productId);
    if (mine.length === 0) return emptyCoverage();
    const { data: cohorts } = await supabase
      .from("creative_cohort_drafts")
      .select("plan_id, creatives")
      .eq("user_id", userId)
      .in("plan_id", mine.map((p) => p.id));
    const byPlan = new Map();
    for (const c of cohorts || []) {
      byPlan.set(c.plan_id, Array.isArray(c.creatives) ? c.creatives : []);
    }

    const tested = {};
    const drafted = {};
    const angles = [];
    let campaigns = 0;

    for (const plan of mine) {
      const creatives = byPlan.get(plan.id) || [];
      if (creatives.length === 0) continue;
      campaigns += 1;
      const reachedMeta = REACHED_META.has(plan.status);
      const bucket = reachedMeta ? tested : drafted;

      for (const creative of creatives) {
        const format = normalizeFormat(creative);
        // An ad with no picture was never actually made, whatever the plan says.
        if (!creative?.asset_id && !(creative?.cards || []).some((k) => k?.asset_id)) continue;
        bucket[format] = (bucket[format] || 0) + 1;
        const label = creative?.angle?.label || creative?.angle_label || null;
        if (label) angles.push({ label, format, reachedMeta });
      }
    }

    return {
      tested,
      drafted,
      angles,
      campaigns,
      untriedFormats: FORMATS.filter((f) => !tested[f] && !drafted[f]),
    };
  } catch (err) {
    console.error("[formatCoverage] failed:", err);
    return null;
  }
}

function emptyCoverage() {
  return { tested: {}, drafted: {}, angles: [], campaigns: 0, untriedFormats: [...FORMATS] };
}

/** One creative's format. media_type is the built truth; the angle's is the intent. */
function normalizeFormat(creative) {
  const raw = creative?.media_type || creative?.angle?.recommended_format || "image";
  return FORMATS.includes(raw) ? raw : "image";
}

/**
 * The coverage as a prompt block, or "" when there is nothing to say.
 *
 * Facts only, no instruction on what to pick — format is a judgment call and the
 * strategist makes it from the facts. Stating "so test video next" here would be
 * a rule masquerading as data, and this repo has learned that lesson: give the
 * LLM the menu and the numbers, not the conclusion.
 */
export function renderFormatCoverageBlock(coverage, productName) {
  if (!coverage || coverage.campaigns === 0) {
    return productName
      ? `[FORMAT HISTORY]\nNo ads have been built for ${productName} yet. Nothing has been tested in any format.`
      : "";
  }
  const lines = ["[FORMAT HISTORY]"];
  const name = productName || "this product";
  const count = (bucket) => FORMATS
    .filter((f) => bucket[f])
    .map((f) => `${bucket[f]} ${f}${bucket[f] > 1 ? "s" : ""}`)
    .join(", ");

  const ran = count(coverage.tested);
  const only = count(coverage.drafted);
  lines.push(ran
    ? `${name} has run in Meta: ${ran}.`
    : `${name} has never had an ad reach Meta.`);
  if (only) lines.push(`Built but never launched: ${only}. Drafting is not a test — these prove nothing about what works.`);
  /**
   * ⚠️ ONLY FORMATS BLOT CAN ACTUALLY BUILD. "Never tried" reads as an opportunity, and
   * with video generation off it was pointing at a door that does not open. Live
   * 2026-08-19: this block said video had never been tried, and Blot told the owner "a
   * video test needs more conversion signal to read" — reasoning about a format the
   * voice rule in the same prompt forbids it to offer. Two true statements arguing.
   *
   * A format already RUN stays in the history above whatever the switch says: that is
   * something that happened, and hiding it would make Blot blind to its own past.
   */
  const untriedNow = coverage.untriedFormats.filter((f) => AVAILABLE_AD_FORMATS.includes(f));
  if (untriedNow.length) {
    lines.push(`Never tried in any form: ${untriedNow.join(", ")}.`);
  }

  // Angle x format, so "we tested this angle as a static but never as video" is
  // visible — that pairing is usually the real gap, not the format alone.
  const byAngle = new Map();
  for (const a of coverage.angles) {
    if (!byAngle.has(a.label)) byAngle.set(a.label, new Set());
    byAngle.get(a.label).add(a.format);
  }
  if (byAngle.size) {
    lines.push("Angles tried, and in which format:");
    for (const [label, formats] of [...byAngle].slice(0, 8)) {
      lines.push(`  - ${label}: ${[...formats].join(", ")}`);
    }
  }
  return lines.join("\n");
}
