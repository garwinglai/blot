/**
 * Deterministic builder for the chat-side "Alerts & concerns" section.
 *
 * Reads from `viability` (learningPhaseViabilityCheck) and `predictions`
 * (computeProfitabilityCheck), both already computed during plan creation.
 * No new LLM calls.
 *
 * Returns markdown text. Always returns content. When nothing is wrong,
 * the user still sees a "looks healthy" line.
 *
 * Voice rules:
 * - No tildes, no em dashes, no semicolons.
 * - Numbers stay. Jargon (ROAS, CPA, learning phase) is always paired with a
 *   plain-English line right after.
 * - Short sentences. 5 words over 15 when possible.
 */

const dollars = (cents) => (cents == null ? null : Math.round(cents / 100));

function fmtMoney(cents) {
  const d = dollars(cents);
  return d == null ? "" : `$${d.toLocaleString("en-US")}`;
}

/**
 * Scrub AI-style punctuation from upstream copy (remedies, alternatives) so
 * the chat sections stay in the project voice. Em dashes become commas,
 * tildes become "around", semicolons become periods.
 */
function normalizeVoice(text) {
  if (!text) return text;
  return text
    .replace(/\s*[—–]\s*/g, ", ")
    .replace(/~\s*/g, "around ")
    .replace(/\s*;\s*/g, ". ")
    .replace(/ {2,}/g, " ")
    .trim();
}

function eventNoun(objective) {
  if (objective === "OUTCOME_LEADS") return "lead";
  if (objective === "OUTCOME_TRAFFIC") return "click";
  return "sale";
}

function buildLearningAlert(viability, dailyBudgetCents, objective) {
  if (!viability || viability.learningPhaseRisk !== "high") return null;

  const projected = Math.round(viability.projectedWeeklyConversions ?? 0);
  const recommendedDaily = fmtMoney(viability.recommendedBudgetCents);
  const event = eventNoun(objective);
  const eventPlural = `${event}s`;

  const isCritical = projected < 30;

  const recommendations = (viability.remedies || [])
    .slice(0, 3)
    .map((r) => normalizeVoice(r.detail || r.label))
    .filter(Boolean);

  // Fallback when upstream returns no remedies. These are the only factual
  // levers for clearing the learning phase: more total budget, fewer ad sets
  // (so spend pools), or a cheaper optimization event.
  if (recommendations.length === 0) {
    if (recommendedDaily) {
      recommendations.push(
        `Raise daily budget to ${recommendedDaily} so Meta gets enough ${eventPlural} in the first week to learn from.`
      );
    } else {
      recommendations.push(
        `Raise daily budget so Meta gets enough ${eventPlural} in the first week to learn from.`
      );
    }
    recommendations.push(
      `Pick a cheaper optimization event (like add-to-cart or form view) so the 50-${event} bar is easier to clear.`
    );
    recommendations.push(
      `Combine ad sets into one if you have multiple, so all your spend pools toward the same audience.`
    );
  }

  if (!isCritical && recommendations.length < 3) {
    recommendations.push(
      `If you can live with slightly higher costs while Meta figures things out, this is still worth running. Bumping to ${recommendedDaily} a day removes the risk.`
    );
  }

  const title = isCritical
    ? "Budget is too low to learn"
    : "Budget is tight for the first week";

  const explanation =
    `Meta needs around 50 ${eventPlural} in your first 7 days to figure out who your buyers are. `
    + `This is called the learning phase. `
    + `At ${fmtMoney(dailyBudgetCents)} a day, you'll likely get about ${projected} ${eventPlural} that week. `
    + `Numbers come from industry averages, so yours can shift up or down.`;

  return { title, explanation, recommendations };
}

function buildProfitabilityAlert(predictions, marginPercent, aovCents) {
  if (!predictions || predictions.verdict === "green") return null;

  const projectedRoas = predictions.projectedRoas;
  const breakEvenRoas = predictions.breakEvenRoas;
  const isCritical = predictions.verdict === "red";

  const breakEvenDollars = breakEvenRoas?.toFixed(2);
  const projectedDollars = projectedRoas?.toFixed(2);

  const recommendations = (predictions.alternatives || [])
    .slice(0, 3)
    .map((a) => normalizeVoice(a.description))
    .filter(Boolean);

  // Fallback when upstream returns no alternatives. This happens when no
  // single-lever fix is realistic (e.g., required price would 3x AOV, or
  // required margin exceeds 95%). The three factual levers are still price,
  // margin, and creative quality (per profitabilityCheck.js source comment),
  // so we surface them qualitatively with an honest "may need to combine" line.
  if (recommendations.length === 0) {
    recommendations.push(
      `Raise your price. Higher revenue per sale moves you closer to break even, even if a small bump isn't enough on its own.`
    );
    recommendations.push(
      `Improve your profit margin by lowering product cost or bundling. Lower costs mean more profit per sale, so you need fewer sales to break even.`
    );
    recommendations.push(
      `Test new creative (hooks, visuals, copy). Better creative lifts click-through and conversion rates, which is the fastest way to bring ad costs down per sale.`
    );
  }

  if (!isCritical && recommendations.length < 3) {
    recommendations.push(
      "If you can absorb the gap during the first week, this is still worth running. Real cost per sale often beats projections once Meta finds your buyers."
    );
  }

  const title = isCritical
    ? "Likely to lose money at current price and margin"
    : "Profit margin is thin at current numbers";

  const explanation =
    `For every $1 you spend on ads, you'd need to bring back $${breakEvenDollars} in sales just to break even. `
    + `Right now we project closer to $${projectedDollars} back per $1 spent. `
    + `Math is based on your ${fmtMoney(aovCents)} order size, ${marginPercent || 0}% profit margin, and industry-average ad costs. `
    + `Your real numbers can shift.`;

  return { title, explanation, recommendations };
}

function renderAlertMarkdown(alert) {
  let md = `**${alert.title}**\n\n${alert.explanation}`;
  if (alert.recommendations?.length > 0) {
    md += `\n\n` + alert.recommendations.map((r) => `- ${r}`).join("\n");
  }
  return md;
}

/**
 * @param {object} planData - The full plan_data object from proposePlanDocument.
 * @returns {string} - Markdown text section. Empty string if no plan.
 */
export function buildPlanAlertsText(planData) {
  if (!planData) return "";

  const alerts = [
    buildLearningAlert(planData.viability, planData.daily_budget_cents, planData.objective),
    buildProfitabilityAlert(planData.predictions, planData.margin_percent, planData.aov_cents),
  ].filter(Boolean);

  if (alerts.length === 0) {
    return `**Alerts & concerns**\n\nLooks healthy. Budget, profit margin, and the first-week math all check out.`;
  }

  const summary = alerts.length === 1
    ? `One thing to know before you launch.`
    : `${alerts.length} things to know before you launch.`;

  return `**Alerts & concerns**\n\n${summary}\n\n` + alerts.map(renderAlertMarkdown).join("\n\n");
}
