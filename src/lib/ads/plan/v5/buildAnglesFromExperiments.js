/**
 * Freeze the launching angles into plan_data.test_structure, from the launch rows
 * (pushRows.buildPushRows — one experiment per angle, built from the drafts). Bumps
 * plan_data.version. Appends an audit_log entry of type angle_backfill.
 *
 * ⚠️ NOTHING READS angles_under_test today (checked 2026-10-28) — the analyzer claim below
 * was the intent, not the wiring.
 *
 * Pure — caller persists. Extracted from push/route.js so it can run at
 * approve-creatives time (when the user finalizes selected angles), not just
 * at push time. The analyzer reads angles_under_test to attribute performance
 * per angle, and Blot uses each angle's hypothesis to explain what's being
 * tested in future check-ins.
 *
 * hypothesisByAngle is optional. When provided, each angle's `hypothesis` is
 * pulled from the map (keyed by angle_id). When absent or missing a key, the
 * angle keeps any prior hypothesis already on plan_data — preserving work
 * across re-runs that don't regenerate the LLM framing.
 */

export function buildAnglesFromExperiments({
  planData,
  experiments,
  generatedAds,
  hypothesisByAngle = null,
}) {
  if (!planData?.test_structure) return planData;

  const priorAngles = Array.isArray(planData.test_structure.angles_under_test)
    ? planData.test_structure.angles_under_test
    : [];
  const priorHypothesisByAngle = {};
  for (const a of priorAngles) {
    if (a?.angle_id && typeof a.hypothesis === "string" && a.hypothesis) {
      priorHypothesisByAngle[a.angle_id] = a.hypothesis;
    }
  }

  const angles = (experiments || []).map((e) => {
    const angleId = e.angle_id || null;
    const fresh = angleId && hypothesisByAngle?.[angleId];
    const prior = angleId ? priorHypothesisByAngle[angleId] : null;
    return {
      angle_id: angleId,
      ads_assigned: (generatedAds || []).filter((a) => a.experiment_id === e.id).length,
      hypothesis: fresh || prior || "",
      source: "launch",
      confidence: "moderate",
    };
  });

  const auditLog = Array.isArray(planData.audit_log) ? planData.audit_log : [];
  const nextVersion = (planData.version || 1) + 1;

  return {
    ...planData,
    version: nextVersion,
    test_structure: {
      ...planData.test_structure,
      angles_under_test: angles,
    },
    audit_log: [
      ...auditLog,
      {
        type: "angle_backfill",
        at: new Date().toISOString(),
        version_after: nextVersion,
        angle_count: angles.length,
        ad_count: (generatedAds || []).length,
        hypothesis_generated: !!hypothesisByAngle,
      },
    ],
  };
}
