/**
 * Diagnosis orchestrator — pure function, no DB calls.
 * Runs safety gates then evaluates all 10 rules.
 *
 * @deprecated since 5.0 — Legacy v4 diagnosis orchestrator. v5 plans skip
 * this path; see src/services/analysis/v5/analyzer.js (the diagnostic tree).
 * Gated upstream in processUser.js behind !isV5Plan(plan.plan_data).
 */

import { checkLearningPhase, checkColdStart, checkMinimumData } from "./safetyGates";
import { DIAGNOSIS_RULES } from "./rules";

/**
 * @param {object} healthScore - Output from computeHealthScore
 * @param {object} metrics - Output from buildDiagnosisMetrics
 * @param {object} profileData - { breakEvenROAS, breakEvenCPA, nicheCategory }
 * @returns {Array<{ ruleKey, severity, title, prescription, signalData }>}
 */
export function runDiagnosis(healthScore, metrics, profileData) {
  // Safety gate 1: learning phase blocks everything except learning_hold
  const learning = checkLearningPhase(metrics.effectiveStatus);
  if (learning.blocked) {
    const learningRule = DIAGNOSIS_RULES.find((r) => r.key === "learning_hold");
    return learningRule
      ? [{ ruleKey: learningRule.key, severity: learningRule.severity, title: learningRule.title, prescription: learningRule.prescription, signalData: { gate: "learning" } }]
      : [];
  }

  // Safety gate 2: minimum data required
  const dataCheck = checkMinimumData(metrics.totalImpressions, metrics.totalClicks);
  if (!dataCheck.sufficient) return [];

  // Safety gate 3: cold start = observe-only (info + critical only — critical rules like
  // statistically_dead must fire even during cold start to prevent wasting budget)
  const coldStart = checkColdStart(metrics.daysSinceStart, metrics.totalConversions);
  const allowedSeverities = coldStart.observeOnly
    ? new Set(["info", "critical"])
    : new Set(["info", "watch", "warning", "critical"]);

  // Attach compositeHealth to healthScore for rule access
  const enrichedScore = { ...healthScore, compositeHealth: healthScore.compositeHealth };

  const matched = [];
  for (const rule of DIAGNOSIS_RULES) {
    if (rule.key === "learning_hold") continue; // Already handled above
    if (!allowedSeverities.has(rule.severity)) continue;

    try {
      if (rule.match(enrichedScore, metrics)) {
        matched.push({
          ruleKey: rule.key,
          severity: rule.severity,
          title: rule.title,
          prescription: rule.prescription,
          signalData: { healthScore: enrichedScore.compositeHealth },
        });
      }
    } catch {
      // Rule match threw — skip silently
    }
  }

  return matched;
}
