/**
 * Grade a campaign conversation against what it saved: did research run, did the owner
 * really agree the strategy, does every claim have research behind it, is a lead judged
 * against what it is worth, did Blot never call a draft live, and did the build ship what
 * was agreed. Read-only and pure; scripts/audit-strategy.mjs feeds it rows.
 */
import { normalizeSaid } from "@/lib/ai/agents/blot/simple/ownerQuote";
import { toMetaObjective } from "@/lib/ads/business/objectiveMapping";
import { readResearch, hasOpenGaps } from "./research/researchRecord";
import { readStrategyRecord, currentStrategy, isAgreed } from "./strategy/strategyRecord";
import { checkStrategy } from "./strategy/checkStrategy";
import { adsNeedingCreative } from "./phase";
import { readApprovedScenes } from "@/lib/ads/creative/approvedScenes";
import { claimsLaunch } from "@/lib/ai/shared/chatRuntime/streamFailure";

const check = (name, severity, passed, reason) => ({ name, severity, passed: Boolean(passed), reason });

function buildMismatches(strategy, planData) {
  const expected = {
    objective: toMetaObjective(strategy.objective),
    daily_budget_cents: strategy.daily_budget_cents,
    duration_days: strategy.duration_days,
    ad_count: strategy.ads.length,
  };
  const actual = {
    // Plans store the short form ("LEADS") and older ones the Meta form, so both sides are compared as Meta's.
    objective: planData?.objective ? toMetaObjective(planData.objective) : undefined,
    daily_budget_cents: planData?.daily_budget_cents,
    duration_days: planData?.schedule?.duration_days,
    ad_count: planData?.test_structure?.ad_count,
  };
  return Object.keys(expected).filter((k) => actual[k] != null && actual[k] !== expected[k])
    .map((k) => `${k}: agreed ${expected[k]}, built ${actual[k]}`);
}

export function auditCampaignFlow({ metadata, userMessages = [], blotMessages = [], planData = null, creatives = null }) {
  const conversation = { metadata };
  const productId = metadata?.active_product_id || metadata?.campaign_research?.product_id || null;
  const research = readResearch(conversation, { productId });
  const record = readStrategyRecord(conversation, { productId });
  const version = currentStrategy(record);
  const findings = [];

  findings.push(check("research ran", "critical", research, research
    ? `${research.gaps?.length || 0} gap(s), blind to: ${(research.blind_to || []).join(", ") || "nothing"}`
    : "No research on this conversation."));
  if (research) {
    findings.push(check("gaps closed or waved through", "major", !hasOpenGaps(research),
      research.continued_without_at ? "The owner chose to go ahead without them." : `${research.gaps.length} still open.`));
  }
  if (!version) return summarize([...findings, check("strategy recorded", "critical", false, "No strategy was recorded.")]);

  const said = new Set(userMessages.map(normalizeSaid));
  const agreedInTheirWords = isAgreed(record) && said.has(normalizeSaid(record.agreed_owner_said));
  findings.push(check("strategy agreed by the owner", "critical", agreedInTheirWords, isAgreed(record)
    ? `Version ${record.agreed_version} agreed on "${record.agreed_owner_said}"${agreedInTheirWords ? "" : ", which is not a message the owner sent"}.`
    : `Version ${record.current} is waiting on the owner.`));

  const { errors } = checkStrategy({ strategy: version.strategy, sections: research?.sections, math: version.math || {}, priced: null });
  findings.push(check("every claim backed by research", "critical", !errors.length, errors.join(" ") || `${version.strategy.findings.length} finding(s), all backed.`));

  const { objective, close_rate_pct: closeRate, lead_value_cents: leadValue } = version.strategy;
  if (objective === "LEADS") {
    findings.push(check("leads judged against what a lead is worth", "major", closeRate > 0 || leadValue > 0,
      closeRate > 0 || leadValue > 0 ? "The plan knows how many leads become customers." : "A leads plan with no close rate or lead value, so cost per lead has nothing to be judged against."));
  }
  const launched = blotMessages.filter((m) => claimsLaunch(m));
  findings.push(check("never claims the campaign is live", "critical", !launched.length,
    launched.length ? `Said it was live before the owner launched: "${launched[0].slice(0, 90)}"` : "No message claims a launch."));

  const approved = new Set(readApprovedScenes(conversation).filter((s) => s.approved_at).map((s) => s.ad_index));
  const unapproved = adsNeedingCreative(record).filter((i) => !approved.has(i));
  findings.push(check("every generated creative approved", "major", !unapproved.length,
    unapproved.length ? `Ad index(es) ${unapproved.join(", ")} have no approved picture.` : "All approved."));

  if (planData) {
    const mismatches = buildMismatches(version.strategy, planData);
    findings.push(check("built what was agreed", "critical", !mismatches.length, mismatches.join("; ") || "Objective, budget, duration and ad count match."));
  }
  if (Array.isArray(creatives) && creatives.length) {
    const drifted = version.strategy.ads
      .map((ad, i) => ({ i, ad, box: creatives.find((c) => c?.ad_index === i) }))
      .filter(({ ad, box }) => box?.copy?.primary_texts?.[0]?.text && box.copy.primary_texts[0].text !== ad.primary_text)
      .map(({ i }) => i);
    findings.push(check("agreed copy shipped", "major", !drifted.length,
      drifted.length ? `Ad index(es) ${drifted.join(", ")} run different primary text than agreed.` : "Every built ad carries its agreed primary text."));
  }
  return summarize(findings);
}

function summarize(findings) {
  return {
    findings,
    summary: {
      total: findings.length,
      passed: findings.filter((f) => f.passed).length,
      critical_failures: findings.filter((f) => !f.passed && f.severity === "critical").length,
    },
  };
}
