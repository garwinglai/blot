/**
 * Build the 11 declared branch_points for v5 plan_data.
 *
 * Master doc Section 10: 11 branches locked in v1. Phase B writes them as
 * declared references only (branch_id + playbook_ref string). Phase F
 * populates trigger_rule, deterministic_diagnostics, and user_action with
 * real evaluation logic.
 *
 * trigger_rule and user_action stay empty strings here — they are filled
 * by the analyzer at evaluation time. alternatives[] and
 * deterministic_diagnostics[] start empty.
 */

// Source: master doc Section 10 — 11 branches locked v1 | confidence: HIGH
const BRANCH_DECLARATIONS = Object.freeze([
  { branch_id: "input_drift",          playbook_ref: "diagnosticTree.input_drift@v1" },
  { branch_id: "observability_failure", playbook_ref: "diagnosticTree.observability_failure@v1" },
  { branch_id: "delivery_failure",     playbook_ref: "diagnosticTree.delivery_failure@v1" },
  { branch_id: "hook_failure",         playbook_ref: "diagnosticTree.hook_failure@v1" },
  { branch_id: "click_failure",        playbook_ref: "diagnosticTree.click_failure@v1" },
  { branch_id: "lp_failure",           playbook_ref: "diagnosticTree.lp_failure@v1" },
  { branch_id: "atc_failure",          playbook_ref: "diagnosticTree.atc_failure@v1" },
  { branch_id: "checkout_friction",    playbook_ref: "diagnosticTree.checkout_friction@v1" },
  { branch_id: "scale_signal",         playbook_ref: "scalingDecisionPlaybook.scale_signal@v1" },
  { branch_id: "kill_signal",          playbook_ref: "scalingDecisionPlaybook.kill_signal@v1" },
  { branch_id: "conflict",             playbook_ref: "diagnosticTree.conflict@v1" },
]);

export const BRANCH_IDS = BRANCH_DECLARATIONS.map((b) => b.branch_id);

export function buildBranchPoints() {
  return BRANCH_DECLARATIONS.map(({ branch_id, playbook_ref }) => ({
    branch_id,
    trigger_rule: "",
    playbook_ref,
    alternatives: [],
    deterministic_diagnostics: [],
    user_action: "",
  }));
}
