/**
 * computeAttention — composes the user-facing attention surface for the
 * strategist review card.
 *
 * Three tiers (severity-ordered):
 *   - blockers              — must clear before user can Propose
 *   - validation_failures   — sanity check rejections that survived retry
 *   - warnings              — soft warnings (profitability, learning floor, etc.)
 *
 * Plus context for the user-facing recommendation:
 *   - upgrade_paths         — lifted from decision_context.recommendation
 *   - restraint_reasons     — explicit "what we're not doing" with reasons
 *
 * Pure synchronous compose — no I/O. All inputs already on workingDraft +
 * contextSnapshot.
 */

/**
 * @param {Object} args
 * @param {Object} args.workingDraft
 * @param {Object} args.contextSnapshot
 * @returns {{
 *   blockers: Array,
 *   validation_failures: Array,
 *   warnings: Array,
 *   upgrade_paths: Array,
 *   restraint_reasons: Array,
 *   has_blockers: boolean,
 * }}
 */
export function computeAttention({ workingDraft, contextSnapshot }) {
  const bd = workingDraft?.blot_decisions || {};
  const cs = contextSnapshot || {};
  const decisionContext = bd.decision_context || null;
  const sanityErrors = bd.proposed_plan_meta?.sanity_errors || [];

  const blockers = [];
  const validation_failures = [];
  const warnings = [];

  // ── Blockers (must clear before plan can ship) ─────────────────────────
  // Missing pixel for SALES — campaign creation will fail at Meta API.
  const objective = workingDraft?.user_inputs?.objective_choice || "OUTCOME_SALES";
  const pixelConnected = !!cs.meta?.pixel_id || !!workingDraft?.user_inputs?.pixel_id_choice;
  if ((objective === "OUTCOME_SALES" || objective === "SALES") && !pixelConnected) {
    blockers.push({
      type: "missing_pixel_for_sales",
      title: "Pixel required for Sales campaigns",
      detail: "Sales-objective campaigns optimize on pixel events. Connect your Meta pixel in Settings → Integrations before launching.",
      action_label: "Open Settings",
      action_link: "/settings?panel=integrations",
    });
  }
  // Missing Meta connection
  if (!cs.meta?.ad_account_id) {
    blockers.push({
      type: "no_meta_connection",
      title: "Meta ad account not connected",
      detail: "Connect your Meta Business account in Settings before generating a plan.",
      action_label: "Open Settings",
      action_link: "/settings?panel=integrations",
    });
  }
  // Plan doesn't exist (proposePlanWithLLM returned no_viable_path)
  if (bd.proposed_plan_meta?.source === "no_viable_path") {
    blockers.push({
      type: "no_viable_plan",
      title: "Blot can't generate a viable plan with current inputs",
      detail: "Likely cause: budget too low to clear Meta's learning floor for any optimization event, OR pixel has zero events. Adjust budget or pick a different optimization path.",
    });
  }

  // ── Validation failures (sanity check errors that survived retry) ──────
  // These are surfaced for engineering visibility AND user awareness when
  // the fallback fired. Fallback always passes its own checks by construction
  // so this only fires if both LLM passes failed AND fallback returned null.
  for (const err of sanityErrors) {
    validation_failures.push({
      type: "sanity_check_failed",
      title: "Plan validation issue",
      detail: err.message,
      path: err.path,
      severity: err.severity || "warning",
    });
  }

  // ── Warnings (existing computeSoftWarnings sources) ────────────────────
  for (const w of (bd.soft_warnings || [])) {
    warnings.push({
      type: w.source,
      severity: w.severity,
      title: w.message,
      detail: w.recommendation || null,
      citation: w.citation || null,
    });
  }
  // Add: profitability warning when projected > break-even
  const primary = decisionContext?.recommendation?.primary_path;
  if (primary && primary.profitable_at_target === false) {
    const projected = primary.expected_outcome?.projected_cpa_cents;
    const breakEven = primary.break_even_cpa_cents;
    if (projected && breakEven) {
      warnings.push({
        type: "not_profitable_at_target",
        severity: "critical",
        title: "Projected CPA exceeds break-even",
        detail: `Each conversion at $${(projected / 100).toFixed(0)} loses money against your $${(breakEven / 100).toFixed(0)} break-even. Plan can ship — read carefully before launching.`,
        source: primary.expected_outcome?.source || null,
      });
    }
  }
  // Add: pixel volume thin (any optimization event has insufficient volume)
  const pixelOpts = cs.meta?.pixel_optimization_options;
  if (pixelOpts && !pixelOpts.recommended_event) {
    warnings.push({
      type: "pixel_volume_low",
      severity: "warn",
      title: "Pixel volume too low for optimization",
      detail: pixelOpts.recommended_reason,
    });
  }
  // Add: customer-list exclusion was auto-injected (LLM forgot)
  if (bd.proposed_plan_meta?.exclusion_auto_injected) {
    warnings.push({
      type: "exclusion_auto_injected",
      severity: "info",
      title: "Past-customer exclusion added automatically",
      detail: "Your customer list is being used to skip past buyers in cold prospecting. Blot's strategist forgot to wire it; the safety net caught it.",
    });
  }
  // Add: minimal-safe fallback was used
  if (bd.proposed_plan_meta?.source === "minimal_safe_fallback") {
    warnings.push({
      type: "fallback_plan_used",
      severity: "warn",
      title: "Using safe fallback plan",
      detail: "Blot's primary articulator failed validation; using the deterministic fallback plan. Plan is sound but less personalized than usual.",
    });
  }

  // ── Upgrade paths + restraint reasons (lifted from decision_context) ───
  const upgrade_paths = decisionContext?.recommendation?.upgrade_paths || [];
  const restraint_reasons = decisionContext?.recommendation?.restraint_reasons || [];

  return {
    blockers,
    validation_failures,
    warnings,
    upgrade_paths,
    restraint_reasons,
    has_blockers: blockers.length > 0 || validation_failures.some((v) => v.severity === "blocker"),
  };
}
