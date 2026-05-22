/**
 * Pre-launch compliance recap.
 *
 * Surfaces a soft warning listing the policy rules that apply to this
 * brand's industry — so the user sees them ONE more time before push.
 * Cohort vision pass (Phase 4) is what actually flags violations on
 * specific assets; this recap is a "you're in a regulated vertical —
 * double-check" reminder.
 *
 * Pure given (industryId, extraSacs). Caller (the API route) resolves
 * those from brand_kit + plan_data.
 */

import {
  findApplicableRules,
  rulesBySeverity,
} from "@/playbooks/compliancePolicy";

/**
 * @param {Object} args
 * @param {string} args.industryId - industriesMeta ID (e.g. 'beauty_personal_care')
 * @param {string[]} [args.extraSacs] - explicit SAC categories (e.g. ['alcohol'])
 * @returns {Object} gate row (severity: 'soft' regardless of rule severity)
 */
export function buildComplianceRecap({ industryId, extraSacs = [] }) {
  const rules = findApplicableRules({ industryId, extraSacs });

  // Subtract wildcard / universal rules so the recap focuses on what's
  // specific to THIS brand. Wildcard rules apply to every advertiser
  // and are noisy when listed for everyone.
  const industrySpecific = rules.filter(
    (r) =>
      !r.applies_to_industry.includes("*") &&
      !r.applies_to_sac.includes("*"),
  );

  if (industrySpecific.length === 0) {
    return {
      id: "compliance_recap",
      ok: true,
      severity: "soft",
      title: "Compliance recap",
      detail: "No industry-specific policies flagged for this brand.",
      cta: null,
    };
  }

  const critical = rulesBySeverity(industrySpecific, "critical");
  const warning = rulesBySeverity(industrySpecific, "warning");

  const detailParts = [];
  if (critical.length > 0) {
    detailParts.push(`${critical.length} critical policy${critical.length === 1 ? "" : "ies"}`);
  }
  if (warning.length > 0) {
    detailParts.push(`${warning.length} warning${warning.length === 1 ? "" : "s"}`);
  }
  const detail =
    `${detailParts.join(" + ")} apply to your industry. Double-check creatives before launch.`;

  return {
    id: "compliance_recap",
    ok: critical.length === 0, // critical present → not ok (still soft, but stronger visual)
    severity: "soft",
    title: "Compliance recap",
    detail,
    cta: null,
    meta: {
      critical_policy_ids: critical.map((r) => r.id),
      warning_policy_ids: warning.map((r) => r.id),
      policies: industrySpecific.map((r) => ({
        id: r.id,
        title: r.policy_title,
        severity: r.severity,
        policy_url: r.policy_url,
      })),
    },
  };
}
