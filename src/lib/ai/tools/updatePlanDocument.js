/**
 * update_plan_document tool — Plan Agent updates fields on an existing plan.
 * Recomputes deterministic fields when budget, objective, or audience changes.
 */

import { tool } from "ai";
import { z } from "zod";
import { runGuardrails } from "@/lib/ads/guardrails";
import { BUDGET_TIERS, getBudgetTier } from "@/lib/ads/business/tiers";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { buildCampaignStructure } from "@/lib/ads/draft/buildCampaignStructure";
import { getCreativeMixByTier, getCTAsForObjective } from "@/playbooks/campaignStrategyPlaybooks";
import { maxProductsForBudget } from "@/playbooks/productBudgetPlaybook";
import { META_CTA_DISPLAY } from "@/playbooks/creativePlacementPlaybook";
import {
  inferAwarenessFromObjective,
  AWARENESS_LEVELS,
  HOOK_VARIANTS,
  HOOK_PATTERNS_BY_ANGLE,
  HEADLINE_FORMULAS,
} from "@/playbooks/creativePlaybooks";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { appendAuditEntry, checkVersionBump, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";
import { formatBudgetDisplay, toDailyCents } from "@/lib/utils/budget";

const OBJECTIVE_TO_META = {
  SALES: "OUTCOME_SALES",
  LEADS: "OUTCOME_LEADS",
  TRAFFIC: "OUTCOME_TRAFFIC",
  AWARENESS: "OUTCOME_AWARENESS",
  ENGAGEMENT: "OUTCOME_ENGAGEMENT",
};

export function createUpdatePlanDocumentTool(context) {
  const { supabase, userId, businessProfile, brandKit } = context;

  return tool({
    description:
      "Update an existing campaign plan document. Call when the user asks to change " +
      "something about their plan (budget, audience, objective, creative direction, etc.). " +
      "Only pass the fields that need to change. When budget or objective changes, " +
      "ad sets, CTAs, creative mix, and section context are automatically recomputed.",
    inputSchema: z.object({
      plan_id: z.string().uuid().describe("The plan ID to update"),
      updates: z.object({
        campaign_name: z.string().optional(),
        objective: z.enum(["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"]).optional(),
        budget_cents: z.number().int().positive().optional(),
        budget_period: z.enum(["daily", "weekly", "monthly", "total"]).optional(),
        schedule: z.object({
          start_date: z.string().optional(),
          end_date: z.string().optional(),
          duration_days: z.number().int().min(1).optional(),
        }).optional(),
        audience: z.object({
          type: z.enum(["cold", "warm", "lookalike", "mixed"]).optional(),
          description: z.string().optional(),
          interests: z.array(z.string()).optional(),
        }).optional(),
        creative_direction: z.object({
          angles: z.array(z.string()).optional(),
          tone: z.string().optional(),
          key_messages: z.array(z.string()).optional(),
        }).optional(),
        ad_copy: z.object({
          hooks: z.array(z.string()).optional(),
          headlines: z.array(z.string()).optional(),
          primary_text: z.array(z.string()).optional(),
        }).optional(),
        success_metrics: z.object({
          kpis: z.array(z.string()).optional(),
        }).optional(),
        hypothesis: z.string().optional(),
        rationale: z.string().optional(),
        product_focus: z.string().optional(),
        scaling_notes: z.string().optional(),
        decision_framework: z.array(z.object({
          signal: z.string(),
          threshold: z.string(),
          action: z.string(),
        })).optional(),
        // Trust & transparency
        trust_builders: z.object({
          post_launch_commitment: z.string().optional(),
          projected_outcome_range: z.string().optional(),
          business_specific_insight: z.string().optional(),
          continuation_plan: z.string().optional(),
        }).optional(),
        learning_phase: z.object({
          explanation: z.string().optional(),
          duration_days: z.number().int().optional(),
          what_to_expect: z.string().optional(),
          why_no_changes: z.string().optional(),
        }).optional(),
        decision_whys: z.object({
          objective: z.string().optional(),
          targeting: z.string().optional(),
          budget_split: z.string().optional(),
          creative_mix: z.string().optional(),
          refresh_cadence: z.string().optional(),
        }).optional(),
      }),
    }),
    execute: async (args) => {
      if (!supabase || !userId) {
        return JSON.stringify({ error: "Authentication required" });
      }

      const { data: existing, error: fetchErr } = await supabase
        .from("campaign_plans")
        .select("id, plan_data, status, version")
        .eq("id", args.plan_id)
        .eq("user_id", userId)
        .single();

      if (fetchErr || !existing) {
        return JSON.stringify({ error: "Plan not found" });
      }

      if (existing.status === "pushed") {
        return JSON.stringify({ error: "Cannot update a plan that has already been pushed to Meta." });
      }

      // Deep merge updates into existing plan_data
      const merged = { ...existing.plan_data };
      const changedFields = [];

      for (const [key, value] of Object.entries(args.updates)) {
        if (value === undefined) continue;
        changedFields.push(key);

        if (typeof value === "object" && !Array.isArray(value) && merged[key] && typeof merged[key] === "object") {
          merged[key] = { ...merged[key], ...value };
        } else {
          merged[key] = value;
        }
      }

      const budgetChanged = changedFields.includes("budget_cents") || changedFields.includes("budget_period");
      const objectiveChanged = changedFields.includes("objective");
      const audienceChanged = changedFields.includes("audience");
      const anglesChanged = changedFields.includes("creative_direction") && args.updates.creative_direction?.angles;

      // Recompute budget_display
      if (budgetChanged) {
        merged.budget_display = formatBudgetDisplay(merged.budget_cents, merged.budget_period || "daily");
      }

      // Recompute deterministic fields when budget or objective changes
      if (budgetChanged || objectiveChanged) {
        const metaObjective = OBJECTIVE_TO_META[merged.objective] || "OUTCOME_LEADS";
        const dailyCents = toDailyCents(merged.budget_cents, merged.budget_period || "daily", merged.schedule?.duration_days || 14);
        const budgetTier = getBudgetTier(dailyCents);
        const tierDef = BUDGET_TIERS[budgetTier];

        // Guardrails
        const guardrailDraft = {
          objective: metaObjective,
          budget_total_cents: dailyCents,
          ad_sets: [{ name: "Broad", budget_cents: dailyCents, targeting: {}, optimization_event: metaObjective }],
        };
        const result = runGuardrails(guardrailDraft, { budgetTier });
        if (!result.pass) {
          return JSON.stringify({ error: result.error, suggestion: result.suggestion });
        }

        // Recompute ad_sets
        const structure = buildCampaignStructure({
          budgetCents: dailyCents,
          objective: metaObjective,
          businessProfile: businessProfile || {},
        });
        merged.ad_sets = structure.ad_sets.map((as) => ({
          name: as.name,
          budget_split_pct: structure.ad_sets.length === 1 ? 100 : Math.round(100 / structure.ad_sets.length),
          budget_cents: as.budget_cents,
          targeting_notes: "Let Meta optimize (Advantage+)",
        }));
        merged.architecture_reasoning = structure.reasoning;
        merged.budget_tier = budgetTier;

        // Recompute CTAs
        const validCTAs = getCTAsForObjective(metaObjective);
        const creativeMix = getCreativeMixByTier(budgetTier);
        merged.creative_mix = creativeMix;
        merged.ad_copy = {
          ...merged.ad_copy,
          ctas: validCTAs.slice(0, creativeMix.ctas).map((cta) => META_CTA_DISPLAY[cta] || cta),
        };
        merged.max_products = maxProductsForBudget(dailyCents, budgetTier);
        merged.refresh_cadence = tierDef.refreshCadence;

        // Recompute success metrics
        const aovCents = brandKit?.aov_cents || businessProfile?.AOV || null;
        const marginPercent = existing.plan_data?.margin_percent || null;
        if (marginPercent && marginPercent > 0) {
          merged.success_metrics = {
            ...merged.success_metrics,
            target_roas: Math.round(calculateBreakEvenROAS(marginPercent) * 10) / 10,
            target_cpa_cents: aovCents && aovCents > 0 ? calculateBreakEvenCPA(aovCents, marginPercent) : null,
          };
        }

        // Recompute learning phase viability
        merged.viability = learningPhaseViabilityCheck({
          dailyBudgetCents: dailyCents,
          targetCpaCents: merged.success_metrics?.target_cpa_cents || null,
          adSetCount: merged.ad_sets?.length || 1,
          metaObjective,
          industryCategory: brandKit?.industry_category || businessProfile?.industry || null,
          brandKit,
        });
      }

      // Recompute awareness chain when objective or angles change
      if (objectiveChanged || anglesChanged) {
        const metaObjective = OBJECTIVE_TO_META[merged.objective] || "OUTCOME_LEADS";
        const awarenessLevel = inferAwarenessFromObjective(metaObjective);
        const awarenessDef = AWARENESS_LEVELS[awarenessLevel] || AWARENESS_LEVELS.solution_aware;
        const hookVariants = HOOK_VARIANTS[awarenessLevel] || HOOK_VARIANTS.solution_aware;
        const selectedAngles = merged.creative_direction?.angles || [];

        const hookPatternsByAngle = {};
        const headlineFormulasByAngle = {};
        for (const angle of selectedAngles) {
          if (HOOK_PATTERNS_BY_ANGLE[angle]) hookPatternsByAngle[angle] = HOOK_PATTERNS_BY_ANGLE[angle];
          if (HEADLINE_FORMULAS[angle]) headlineFormulasByAngle[angle] = HEADLINE_FORMULAS[angle];
        }

        merged.awareness_level = awarenessLevel;
        merged.hook_strategy = {
          focus: awarenessDef.hookFocus,
          variants: hookVariants,
          patterns_by_angle: hookPatternsByAngle,
          headline_formulas_by_angle: headlineFormulasByAngle,
        };
      }

      // Recompute section_context when relevant fields change
      if (budgetChanged || objectiveChanged || audienceChanged || anglesChanged) {
        const metaObjective = OBJECTIVE_TO_META[merged.objective] || "OUTCOME_LEADS";
        const sectionDailyCents = toDailyCents(merged.budget_cents, merged.budget_period || "daily", merged.schedule?.duration_days || 14);
        const budgetTier = merged.budget_tier || getBudgetTier(sectionDailyCents);
        const tierDef = BUDGET_TIERS[budgetTier];
        const awarenessLevel = merged.awareness_level || inferAwarenessFromObjective(metaObjective);
        const awarenessDef = AWARENESS_LEVELS[awarenessLevel] || AWARENESS_LEVELS.solution_aware;
        const selectedAngles = merged.creative_direction?.angles || [];

        merged.section_context = {
          ...merged.section_context,
          architecture: `${budgetTier.replace("_", " ")} (${merged.budget_display}). ${merged.architecture_reasoning || ""}`,
          creative: `Your ${merged.objective} objective targets ${awarenessDef.label} audiences. Hook strategy: ${awarenessDef.hookFocus}. With ${merged.budget_display} budget, we recommend ${tierDef.creatives.min}-${tierDef.creatives.max} creatives across: ${selectedAngles.join(", ") || "default"}.`,
          creative_framework: {
            awareness_level: awarenessLevel,
            awareness_label: awarenessDef.label,
            hook_focus: awarenessDef.hookFocus,
            hook_variants: merged.hook_strategy?.variants || [],
            hook_patterns: merged.hook_strategy?.patterns_by_angle || {},
            headline_formulas: merged.hook_strategy?.headline_formulas_by_angle || {},
          },
        };

        if (audienceChanged) {
          merged.section_context.audience = `${merged.architecture_reasoning || ""} Audience type: ${merged.audience?.type || "cold"}.`;
        }
      }

      // ── Version bump + audit (post-launch only) ──
      const isLaunched = existing.status !== "draft";
      const versionBump = isLaunched
        ? checkVersionBump(existing.plan_data, merged)
        : { shouldBump: false, trigger: null };

      const updatePayload = { plan_data: merged, updated_at: new Date().toISOString() };

      if (merged.viability) {
        updatePayload.viability = merged.viability;
      }

      if (versionBump.shouldBump) {
        updatePayload.version = (existing.version || 1) + 1;
      }

      const { data: updated, error: updateErr } = await supabase
        .from("campaign_plans")
        .update(updatePayload)
        .eq("id", args.plan_id)
        .eq("user_id", userId)
        .select("id, plan_data, version")
        .single();

      if (updateErr) {
        return JSON.stringify({ error: `Failed to update plan: ${updateErr.message}` });
      }

      // Audit entries only for launched plans (approved/pushed)
      if (isLaunched) {
        if (versionBump.shouldBump) {
          await appendAuditEntry(supabase, args.plan_id, {
            action: "version_bump",
            version: updated.version,
            trigger: versionBump.trigger,
            action_type: "user_edit",
            by: "user",
            source: "chat",
            snapshot: buildStrategicSnapshot(merged),
          });
        }

        await appendAuditEntry(supabase, args.plan_id, {
          action: "plan_updated",
          reason: `Changed: ${changedFields.join(", ")}`,
          trigger: versionBump.trigger || "user_edit",
          action_type: "user_edit",
          by: "user",
          source: "chat",
        });
      }

      return JSON.stringify({
        plan_id: updated.id,
        plan_data: updated.plan_data,
        changed_fields: changedFields,
      });
    },
  });
}
