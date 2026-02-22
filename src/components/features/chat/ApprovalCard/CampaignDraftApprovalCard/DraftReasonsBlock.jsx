"use client";

/**
 * Surfaces Blot's reasons for objective, audience, and number of ads to test
 * above the campaign draft card. Suggestions only when budget is too low (from budgetAdequacyPlaybook).
 */
export default function DraftReasonsBlock({ summary }) {
  if (!summary || typeof summary !== "object") return null;

  const objectiveReason =
    summary.objective_override_explanation ||
    summary.objective_placement_reason ||
    null;
  const audienceReason = summary.strategy_reasoning || null;
  const recommendedAds = summary.recommended_ads || [];
  const adsToTestReason =
    recommendedAds.length > 0
      ? `We recommend testing ${recommendedAds.length} ad concept${recommendedAds.length !== 1 ? "s" : ""} — enough variety for Meta to optimize while keeping volume manageable.`
      : summary.ads_to_test_reason || null;
  const budgetSuggestion = summary.budget_suggestion || null;

  const hasAny = objectiveReason || audienceReason || adsToTestReason || budgetSuggestion;
  if (!hasAny) return null;

  const items = [];
  if (objectiveReason) {
    items.push({
      label: "Objective",
      text: summary.objective_override_explanation
        ? objectiveReason
        : `We chose this because ${objectiveReason.charAt(0).toLowerCase() + objectiveReason.slice(1)}`,
    });
  }
  if (audienceReason) {
    items.push({ label: "Audience", text: audienceReason });
  }
  if (adsToTestReason) {
    items.push({ label: "Number of ads to test", text: adsToTestReason });
  }
  if (budgetSuggestion) {
    items.push({ label: "Suggestions", text: budgetSuggestion });
  }

  return (
    <div className="mb-4 space-y-3 text-sm text-ink leading-relaxed">
      {items.map(({ label, text }) => (
        <div key={label}>
          <span className="font-medium text-ink">{label}: </span>
          <span className="text-slate/90">{text}</span>
        </div>
      ))}
    </div>
  );
}
