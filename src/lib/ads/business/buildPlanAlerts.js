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
  const adSets = planData?.ad_sets || [];
  if (adSets.length < 2) return null;
  const retentionSet = adSets.find((a) => a.role === "retention");
  if (!retentionSet) return null;

  const dailyBudgetCents = planData.daily_budget_cents || 0;
  const recommendedDaily = fmtMoney(viability.recommendedBudgetCents);
  const currentDaily = fmtMoney(dailyBudgetCents);
  const projected = Math.round(viability.projectedWeeklyConversions ?? 0);
  const event = eventNoun(planData.objective);
  const eventPlural = `${event}s`;

  const title = "Your budget covers one ad set, not both";

  const explanation =
    `Blot added a retargeting ad set so you can reach your past customers alongside new buyers. `
    + `Meta runs learning separately on each ad set and needs about 50 ${eventPlural} per ad set per week. `
    + `At ${currentDaily} a day split across both, you'd see about ${projected} ${eventPlural} per ad set per week. `
    + `Your ${currentDaily} stays in place. Pick one of the moves below to fix it.`;

  const recommendations = [];
  if (recommendedDaily) {
    recommendations.push(
      `Bump your daily budget to ${recommendedDaily}. Funds learning across both ad sets at projected costs. You committed to ${currentDaily} a day at intake, so this is a real change. Tell Blot "bump my budget to ${recommendedDaily}" to apply.`
    );
  }
  recommendations.push(
    `Drop the retargeting ad set and test prospecting only at ${currentDaily} a day. Stays inside your committed budget. You lose the retention angle for now, but you can add it back once prospecting clears learning. Tell Blot "switch to cold audience only" to apply.`
  );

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
  // Cost metrics: low ratio = better for user. Rate metrics: high ratio = better for user.
  const isAdvantage =
    (worst.kind === "rate" && worst.direction === "high") ||
    (worst.kind === "cost" && worst.direction === "low");

  const title = `Your past ${worst.metric} is unusually ${worst.direction} vs industry`;

  const headline = worst.direction === "high"
    ? `Your past ${worst.metric} is ${xMultiple} the industry average.`
    : `Your past ${worst.metric} is ${xMultiple} the industry average.`;

  const interpretation = isAdvantage
    ? `If your last campaign had a one-off boost (influencer push, viral moment, narrow-audience win), this won't repeat at scale. Testing closer to industry numbers is safer.`
    : `If your last campaign had unusual conditions (broken pixel, audience mismatch, learning never finished), industry is the safer prior. If those conditions still apply, the blended number reflects reality.`;

  const explanation = [
    headline,
    industry_recommended_daily_cents && user_blended_recommended_daily_cents && industry_recommended_daily_cents !== user_blended_recommended_daily_cents
      ? `At industry standards Blot would recommend ${fmtMoney(industry_recommended_daily_cents)} a day. With your data weighted in, Blot recommends ${fmtMoney(user_blended_recommended_daily_cents)} a day.`
      : null,
    interpretation,
  ].filter(Boolean).join(" ");

  const recommendations = [];
  if (industry_recommended_daily_cents && user_blended_recommended_daily_cents && industry_recommended_daily_cents > user_blended_recommended_daily_cents) {
    recommendations.push(
      `Hedge toward industry: raise daily to ${fmtMoney(industry_recommended_daily_cents)} so the campaign survives if your past ${worst.metric} doesn't repeat.`
    );
    recommendations.push(
      `Trust your past: keep the blended ${fmtMoney(user_blended_recommended_daily_cents)} daily. Cheaper if your numbers hold, weaker if they don't.`
    );
  } else if (industry_recommended_daily_cents && user_blended_recommended_daily_cents) {
    recommendations.push(
      `Run the blended recommendation. Your past data anchors close to industry, so the gap is small.`
    );
  }
  recommendations.push(
    `Watch the day-7 review. Real numbers replace this estimate as soon as the campaign generates 10+ ${eventNoun(null)}s.`
  );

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
    return `**Alerts & concerns**\n\nLooks healthy. Budget, profit margin, and the first-week math all check out.`;
  }

  const summary = alerts.length === 1
    ? `One thing to know before you launch.`
    : `${alerts.length} things to know before you launch.`;

  return `**Alerts & concerns**\n\n${summary}\n\n` + alerts.map(renderAlertMarkdown).join("\n\n");
}
