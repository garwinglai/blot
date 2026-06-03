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

import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";
import { getAdSetsFromPlan, getAdSetAudienceRole } from "@/lib/ads/draft/getCampaignsFromPlan";

const dollars = (cents) => (cents == null ? null : Math.round(cents / 100));

function fmtMoney(cents) {
  const d = dollars(cents);
  return d == null ? "" : `$${d.toLocaleString("en-US")}`;
}

/**
 * Render a remedy as `**Label**: detail`. The label is the action the user
 * takes; the detail is the why. We bold the action so the eye lands on it
 * first, with the rationale right after, matching the "we recommend X
 * because Y" voice rule. A colon separates them (em dashes are banned voice).
 * Banned-char scrubbing of the detail happens once at the buildPlanAlertsText
 * boundary via stripBannedFromText, the same canonical the chat finalizer uses.
 */
function formatRemedy(label, detail) {
  const cleanLabel = label?.trim();
  const cleanDetail = detail?.trim();
  if (!cleanLabel) return cleanDetail || null;
  if (!cleanDetail) return `**${cleanLabel}**`;
  return `**${cleanLabel}**: ${cleanDetail}`;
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
    .map((r) => formatRemedy(r.label, r.detail))
    .filter(Boolean);

  // Fallback when upstream returns no remedies. These are the only factual
  // levers for clearing the learning phase: more total budget, fewer ad sets
  // (so spend pools), or a cheaper optimization event.
  if (recommendations.length === 0) {
    if (recommendedDaily) {
      recommendations.push(formatRemedy(`Raise daily to ${recommendedDaily}`, `gives Meta enough events to exit learning.`));
    } else {
      recommendations.push(formatRemedy(`Raise daily budget`, `gives Meta enough events to exit learning.`));
    }
    recommendations.push(formatRemedy(`Switch to a cheaper event`, `add-to-cart clears the 50-event bar faster than purchase.`));
    recommendations.push(formatRemedy(`Combine ad sets`, `spend pools toward one audience instead of splitting.`));
  }

  const title = isCritical
    ? "Budget is too low to learn"
    : "Budget is tight for the first week";

  const explanation =
    `Meta needs around 50 ${eventPlural} in 7 days to learn. `
    + `At ${fmtMoney(dailyBudgetCents)} a day, you'll get about ${projected}.`;

  return { title, explanation, recommendations };
}

/**
 * Specialization of buildLearningAlert for the case where the plan added a
 * retention ad set on top of prospecting and the user's intake-committed
 * budget can't fund learning across both ad sets simultaneously.
 *
 * This alert REPLACES the generic learning alert when it fires — the framing
 * is "Blot added retargeting, here's the budget gap and your two ways out"
 * rather than the generic "budget too low for learning."
 *
 * Two named remedies (matches user spec):
 *   1. Bump daily to fund both ad sets at projected CPA
 *   2. Drop the retention ad set and run prospecting only at current daily
 */
function buildAdSetBudgetMismatchAlert(viability, planData) {
  if (!viability || viability.learningPhaseRisk !== "high") return null;
  const adSets = getAdSetsFromPlan(planData);
  if (adSets.length < 2) return null;
  const retentionSet = adSets.find((a) => getAdSetAudienceRole(a) === "retention");
  if (!retentionSet) return null;

  const dailyBudgetCents = planData.daily_budget_cents || 0;
  const recommendedDaily = fmtMoney(viability.recommendedBudgetCents);
  const currentDaily = fmtMoney(dailyBudgetCents);
  const projected = Math.round(viability.projectedWeeklyConversions ?? 0);
  const event = eventNoun(planData.objective);
  const eventPlural = `${event}s`;

  const title = "Your budget covers one ad set, not both";

  const explanation =
    `Blot added a retargeting ad set. Meta needs around 50 ${eventPlural} per ad set per week to learn. `
    + `At ${currentDaily} a day split across both, you'd get about ${projected} per ad set. Your ${currentDaily} stays in place.`;

  const recommendations = [];
  if (recommendedDaily) {
    recommendations.push(formatRemedy(
      `Raise daily to ${recommendedDaily}`,
      `funds both ad sets at projected CPA. Tell Blot "bump my budget to ${recommendedDaily}".`
    ));
  }
  recommendations.push(formatRemedy(
    `Drop retargeting`,
    `runs prospecting only at ${currentDaily}. Tell Blot "switch to cold audience only".`
  ));

  return { title, explanation, recommendations };
}

/**
 * Surface a >2× divergence between the user's past Meta metrics and industry
 * baselines. The blend math itself is honest, but a one-off campaign (viral
 * push, broken pixel, narrow-audience win) can anchor the recommendation on
 * an anomaly without the user knowing. This alert exposes the gap and shows
 * BOTH the industry-only and blended recommendations side by side so the
 * user can decide whether to trust their past or hedge.
 *
 * Triggers on the most-divergent metric (most distant from 1× ratio). One
 * alert at a time keeps the surface readable.
 */
const SANITY_HIGH = 2.0;
const SANITY_LOW = 0.5;

function buildSanityAnomalyAlert(metricAnomaly) {
  if (!metricAnomaly) return null;
  const { user, industry, industry_recommended_daily_cents, user_blended_recommended_daily_cents } = metricAnomaly;
  if (!user || !industry) return null;

  const candidates = [
    { metric: "CTR", kind: "rate", userValue: user.ctr_pct, industryValue: industry.ctr_pct },
    { metric: "CVR", kind: "rate", userValue: user.cvr_pct, industryValue: industry.cvr_pct },
    { metric: "CPM", kind: "cost", userValue: user.cpm_cents, industryValue: industry.cpm_cents },
    { metric: "CPA", kind: "cost", userValue: user.cpa_cents, industryValue: industry.cpa_cents },
  ];

  let worst = null;
  for (const c of candidates) {
    if (!Number.isFinite(c.userValue) || !Number.isFinite(c.industryValue)) continue;
    if (c.userValue <= 0 || c.industryValue <= 0) continue;
    const ratio = c.userValue / c.industryValue;
    if (ratio < SANITY_HIGH && ratio > SANITY_LOW) continue;
    const distance = Math.max(ratio, 1 / ratio);
    if (!worst || distance > worst.distance) {
      worst = { ...c, ratio, distance, direction: ratio >= 1 ? "high" : "low" };
    }
  }
  if (!worst) return null;

  const xMultiple = worst.direction === "high"
    ? `${worst.ratio.toFixed(1)}×`
    : `${(1 / worst.ratio).toFixed(1)}× lower than`;
  const isAdvantage =
    (worst.kind === "rate" && worst.direction === "high") ||
    (worst.kind === "cost" && worst.direction === "low");

  const title = `Your past ${worst.metric} is unusually ${worst.direction} vs industry`;

  const headline = `Your past ${worst.metric} is ${xMultiple} the industry average.`;

  const interpretation = isAdvantage
    ? `One-off wins (influencer, viral moment) won't repeat at scale. Hedge closer to industry to be safe.`
    : `If past conditions still apply (broken pixel, narrow audience), the blended number is right. If they don't, industry is safer.`;

  const explanation = [
    headline,
    industry_recommended_daily_cents && user_blended_recommended_daily_cents && industry_recommended_daily_cents !== user_blended_recommended_daily_cents
      ? `Industry: ${fmtMoney(industry_recommended_daily_cents)}/day. Blended with your data: ${fmtMoney(user_blended_recommended_daily_cents)}/day.`
      : null,
    interpretation,
  ].filter(Boolean).join(" ");

  const recommendations = [];
  if (industry_recommended_daily_cents && user_blended_recommended_daily_cents && industry_recommended_daily_cents > user_blended_recommended_daily_cents) {
    recommendations.push(formatRemedy(
      `Hedge to industry`,
      `raise daily to ${fmtMoney(industry_recommended_daily_cents)}.`
    ));
    recommendations.push(formatRemedy(
      `Trust your past`,
      `stay at ${fmtMoney(user_blended_recommended_daily_cents)}.`
    ));
  } else if (industry_recommended_daily_cents && user_blended_recommended_daily_cents) {
    recommendations.push(formatRemedy(
      `Run the blended recommendation`,
      `your past data anchors close to industry.`
    ));
  }
  recommendations.push(formatRemedy(
    `Watch the day-7 review`,
    `real numbers replace this fast.`
  ));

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
    .map((a) => formatRemedy(a.label, a.description))
    .filter(Boolean);

  // Fallback when upstream returns no alternatives. This happens when no
  // single-lever fix is realistic (e.g., required price would 3x AOV, or
  // required margin exceeds 95%). The three factual levers are still price,
  // margin, and creative quality (per profitabilityCheck.js source comment),
  // so we surface them qualitatively with an honest "may need to combine" line.
  if (recommendations.length === 0) {
    recommendations.push(formatRemedy(`Raise your price`, `lifts revenue per sale.`));
    recommendations.push(formatRemedy(`Improve margin`, `lower product cost or bundle.`));
    recommendations.push(formatRemedy(`Test new creative`, `better hooks lift click-through and conversion.`));
  }

  const title = isCritical
    ? "Likely to lose money at current price and margin"
    : "Profit margin is thin at current numbers";

  // Show the math inline so users can audit how Blot got here.
  // Break-even ROAS = 1 / margin (e.g. 70% margin → $1.43 back per $1 covers cost).
  // Projected ROAS = projected_revenue / total_spend (sales × AOV ÷ spend).
  const mathParts = [];
  if (Number.isFinite(marginPercent) && marginPercent > 0) {
    mathParts.push(`Break-even $${breakEvenDollars} = 1 ÷ ${marginPercent}% margin.`);
  }
  if (Number.isFinite(predictions.projectedRevenueCents) && Number.isFinite(predictions.totalSpendCents) && predictions.totalSpendCents > 0) {
    const rev = fmtMoney(predictions.projectedRevenueCents);
    const spend = fmtMoney(predictions.totalSpendCents);
    mathParts.push(`Projected $${projectedDollars} = ${rev} revenue ÷ ${spend} spend.`);
  }

  const explanation = [
    `Break-even: $${breakEvenDollars} back per $1. Projected: $${projectedDollars}.`,
    mathParts.length > 0 ? `_${mathParts.join(" ")}_` : null,
  ].filter(Boolean).join("\n\n");

  return { title, explanation, recommendations };
}

function renderAlertMarkdown(alert) {
  let md = `**${alert.title}**\n\n${alert.explanation}`;
  if (alert.recommendations?.length > 0) {
    md += `\n\n*Recommended actions:*\n` + alert.recommendations.map((r) => `- ${r}`).join("\n");
  }
  return md;
}

/**
 * @param {object} planData - The full plan_data object from proposePlanDocument.
 * @returns {string} - Markdown text section. Empty string if no plan.
 */
export function buildPlanAlertsText(planData) {
  if (!planData) return "";

  // Retention-specific mismatch alert takes precedence over the generic
  // learning alert when a retention ad set exists and budget can't fund both.
  // The mismatch alert carries more accurate framing (named retention/
  // prospecting tradeoff + "your budget stays" guarantee) than the generic
  // "budget too low" copy. When it fires, suppress the generic learning alert.
  const mismatchAlert = buildAdSetBudgetMismatchAlert(planData.viability, planData);
  const learningAlert = mismatchAlert
    ? null
    : buildLearningAlert(planData.viability, planData.daily_budget_cents, planData.objective);

  const alerts = [
    mismatchAlert,
    learningAlert,
    buildProfitabilityAlert(planData.predictions, planData.margin_percent, planData.aov_cents),
    buildSanityAnomalyAlert(planData.metric_anomaly),
  ].filter(Boolean);

  if (alerts.length === 0) {
    return stripBannedFromText(`**Alerts & concerns**\n\nLooks healthy. Budget, profit margin, and the first-week math all check out.`);
  }

  const summary = alerts.length === 1
    ? `One thing to know before you launch.`
    : `${alerts.length} things to know before you launch.`;
  const offer = `Tell me which changes you want and I'll handle them for you.`;

  // Single banned-char scrub at the output boundary — this text renders
  // directly (message.metadata.plan_alerts_text), bypassing the chat
  // finalizer, so it gets the same canonical strip here.
  return stripBannedFromText(`**Alerts & concerns**\n\n${summary} ${offer}\n\n` + alerts.map(renderAlertMarkdown).join("\n\n"));
}
