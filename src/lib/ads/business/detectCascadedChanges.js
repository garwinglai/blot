/**
 * Detect downstream changes that a plan edit would trigger.
 *
 * Re-runs recommendCampaignStructure and recommendBudgetType with hypothetical
 * values, diffs against current plan. Returns an array of cascaded changes
 * the AI can explain to the user.
 *
 * @param {Object} originalPlan - Current plan_data
 * @param {Object} hypotheticalPlan - Plan with proposed changes applied
 * @param {Object} brandKit - { industry, ... }
 * @returns {Array<{ field: string, from: any, to: any, reason: string, severity: string }>}
 */

import { recommendCampaignStructure } from "@/playbooks/testingStrategyPlaybook";
import { recommendBudgetType } from "@/playbooks/campaignLifecyclePlaybook";
import { getBudgetTier } from "@/lib/ads/business/tiers";
import { computeBudgetImpact } from "@/lib/ads/business/computeBudgetImpact";
import { inferBusinessModel } from "@/playbooks/businessModelMap";
import { eventForWeeklyPurchases } from "@/lib/ads/business/computeOptimizationEventCascade";

const EVENT_PLAIN = {
  PURCHASE: "Purchase",
  ADD_TO_CART: "Add to Cart",
  VIEW_CONTENT: "View Content",
  LINK_CLICK: "Link Click",
};

export function detectCascadedChanges(originalPlan, hypotheticalPlan, brandKit) {
  const changes = [];
  const safeBrandKit = brandKit || {};

  const origDailyCents = originalPlan.daily_budget_cents || originalPlan.budget_cents || 0;
  const hypDailyCents = hypotheticalPlan.daily_budget_cents || hypotheticalPlan.budget_cents || 0;
  const hypObjective = hypotheticalPlan.objective || "SALES";

  // ── Structure change ──
  const origStructure = originalPlan.structure_decision?.structure || "ADVANTAGE_PLUS";
  const hypBudgetTier = getBudgetTier(hypDailyCents);
  const hypDecision = recommendCampaignStructure({
    budgetTier: hypBudgetTier,
    dailyBudgetCents: hypDailyCents,
    businessModel: inferBusinessModel(safeBrandKit),
    objective: hypObjective,
    hasProductCatalog: false,
  });

  if (hypDecision.structure !== origStructure) {
    changes.push({
      field: "structure_decision.structure",
      from: origStructure,
      to: hypDecision.structure,
      reason: hypDecision.reasoning,
      severity: "structure_change",
    });
  }

  // ── Budget type change ──
  const origBudgetType = originalPlan.budget_type?.type || "daily";
  const hypBudgetType = recommendBudgetType({
    isFirstCampaign: false,
    isTesting: hypDecision.structure === "ABO_CBO",
    hasEndDate: !!hypotheticalPlan.schedule?.end_date,
  });

  if (hypBudgetType.type !== origBudgetType) {
    changes.push({
      field: "budget_type",
      from: origBudgetType,
      to: hypBudgetType.type,
      reason: hypBudgetType.reasoning,
      severity: "budget_type_change",
    });
  }

  // ── Optimization event change (budget or objective change) ──
  const origEvent = originalPlan.optimization_event || "PURCHASE";
  if (hypObjective === "SALES" || hypotheticalPlan.objective?.includes("SALES")) {
    const metaObj = hypObjective.startsWith("OUTCOME_") ? hypObjective : `OUTCOME_${hypObjective}`;
    const industry = safeBrandKit.industry || originalPlan.industry || null;
    try {
      const impact = computeBudgetImpact({
        dailyCents: hypDailyCents,
        objectiveKey: metaObj,
        // Acquisition/events estimate keys on the UNIT PRICE (legacy plans stuffed
        // the resolved value into aov_cents, so fall back to it).
        priceCents: hypotheticalPlan.price_cents || hypotheticalPlan.aov_cents || null,
        marginPercent: hypotheticalPlan.margin_percent || null,
        industryCategory: industry,
      });
      const weeklyPurchases = Math.round(impact.estimatedWeeklyEvents || 0);
      // Same 50/week learning-phase logic as the canonical selector, so the
      // cascade never contradicts the plan's viability warning.
      const newEvent = eventForWeeklyPurchases(weeklyPurchases);
      if (newEvent !== origEvent) {
        const daily = Math.round(hypDailyCents / 100);
        changes.push({
          field: "optimization_event",
          from: origEvent,
          to: newEvent,
          reason: newEvent === "PURCHASE"
            ? `At $${daily}/day you'd clear ~50 purchases a week, enough for Meta to learn on Purchase.`
            : `At $${daily}/day, about ${weeklyPurchases} purchases a week is under Meta's ~50 learning mark, so optimize for ${EVENT_PLAIN[newEvent]} to give it enough signal.`,
          severity: "optimization_change",
        });
      }
    } catch {
      // computeBudgetImpact may fail with missing data — skip event cascade
    }
  } else if (hypObjective !== originalPlan.objective) {
    // Objective changed away from SALES — event changes
    const eventMap = { LEADS: "LEAD", TRAFFIC: "LINK_CLICK", AWARENESS: "REACH", ENGAGEMENT: "POST_ENGAGEMENT" };
    const newEvent = eventMap[hypObjective] || origEvent;
    if (newEvent !== origEvent) {
      changes.push({
        field: "optimization_event",
        from: origEvent,
        to: newEvent,
        reason: `Objective changed to ${hypObjective} — optimization event updated accordingly.`,
        severity: "optimization_change",
      });
    }
  }

  // ── Creative spec change ──
  // Only a REAL structure change cascades into the creative format. Without a
  // structure change the format "difference" is just a default-value artifact
  // (e.g. an older plan with no stored creative_format reads as "static_ads"),
  // which produced a nonsense "ADVANTAGE_PLUS → ADVANTAGE_PLUS" warning.
  const origFormat = originalPlan.campaigns?.[0]?.creative_format || "static_ads";
  const newFormat = hypDecision.creativeSpec?.format || "static_ads";
  if (hypDecision.structure !== origStructure && newFormat !== origFormat) {
    changes.push({
      field: "creative_format",
      from: origFormat,
      to: newFormat,
      reason: `Campaign structure changed from ${origStructure} to ${hypDecision.structure}, so the creative format updates from ${origFormat} to ${newFormat}.`,
      severity: "creative_change",
    });
  }

  // Final guard: never surface a "change" whose before and after are identical.
  return changes.filter((c) => String(c.from) !== String(c.to));
}
