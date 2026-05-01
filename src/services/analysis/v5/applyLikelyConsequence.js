/**
 * v5 Phase F — Likely-consequence-of annotation walk (master §10).
 *
 * After branches 4-8 evaluate, walks the funnel chain and annotates
 * downstream stage findings with `likely_consequence_of: [upstream_branch_id]`
 * when the upstream stage is also below band.
 *
 * "Stage N below band AND stage N-1 below band" → mark stage N's finding
 * with the upstream branch_id. Deterministic. Used by findConflicts (Type 4
 * primary-stage-failure detector) and by the UI BandSourceDrillIn drill-in.
 *
 * Pure function. Mutates in place would be an anti-pattern; returns a new
 * findings array.
 *
 * Source: BLOT-V5-ARCHITECTURE.md §10 | confidence: HIGH.
 */

// Master §5 funnel order (video). For static, hook is absent — chain still
// works (click → lpv → atc → purchase) because we look up the immediate
// upstream by index in the canonical chain.
const STAGE_ORDER = ["impression", "hook", "click", "lpv", "atc", "purchase"];
const STAGE_TO_BRANCH = Object.freeze({
  hook: "hook_failure",
  click: "click_failure",
  lpv: "lp_failure",
  atc: "atc_failure",
  purchase: "checkout_friction",
});

export function applyLikelyConsequence({ findings = [], funnelStates = [] } = {}) {
  if (!findings.length) return findings;
  const failingStages = new Set(
    funnelStates
      .filter((s) => s.severity === "warn" || s.severity === "critical")
      .map((s) => s.stage),
  );
  if (failingStages.size < 2) return findings; // need at least 2 stages failing for chain

  return findings.map((f) => {
    const stage = f.affected_stage;
    if (!stage) return f;
    const idx = STAGE_ORDER.indexOf(stage);
    if (idx <= 0) return f;
    const upstream = STAGE_ORDER[idx - 1];
    if (!failingStages.has(upstream)) return f;
    const upstreamBranch = STAGE_TO_BRANCH[upstream];
    if (!upstreamBranch) return f;
    return {
      ...f,
      finding: {
        ...(f.finding || {}),
        likely_consequence_of: [...(f.finding?.likely_consequence_of || []), upstreamBranch],
      },
    };
  });
}
