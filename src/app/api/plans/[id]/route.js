/**
 * GET /api/plans/:id — Fetch plan by ID
 * PATCH /api/plans/:id — Update plan fields (direct editing + chat-driven updates)
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getBudgetTier, BUDGET_TIERS } from "@/lib/ads/business/tiers";
import { learningPhaseViabilityCheck } from "@/lib/ads/business/learningPhaseViability";
import { appendAuditEntry, checkVersionBump, buildStrategicSnapshot } from "@/lib/ads/business/planAudit";
import { toDailyCents, formatBudgetDisplay } from "@/lib/utils/budget";
import { computeProfitabilityCheck } from "@/lib/ads/business/profitabilityCheck";
import { valuePerResult } from "@/lib/ads/business/valuePerResult";
import { computeCreativeCapacity } from "@/lib/ads/business/creativeCapacity";
import { buildLearningPhase } from "@/lib/ads/business/buildLearningPhase";
import { buildDecisionWhys } from "@/lib/ads/business/buildDecisionWhys";
import { buildGamePlan, deriveAudienceStrategy } from "@/lib/ads/business/buildGamePlan";
import { buildCampaignStructure } from "@/lib/ads/draft/buildCampaignStructure";
import { getCampaignsFromPlan, getAdSetsFromPlan, getAdSetAudienceRole } from "@/lib/ads/draft";
import { computeBudgetImpact } from "@/lib/ads/business/computeBudgetImpact";
import { calculateBreakEvenROAS, calculateBreakEvenCPA } from "@/lib/ads/business/mathHelpers";
import { computeTargetCpa } from "@/lib/ads/business/computeTargetCpa";
import { planRevenuePerOrderCents } from "@/lib/ads/business/planRevenue";
import { getPlanProduct } from "@/lib/ads/plan/planAccessors";
import { legalOptimizationEvent, mergedAdSetEvent } from "@/lib/ads/plan/resolveOptimization";
import { planRequiresReapproval } from "@/lib/ads/business/planRequiresReapproval";
import { shouldSkipDegradedStructureRegen, hasStrategicEdit } from "@/lib/ads/business/restrategizeDiff";
import { mergeLedger } from "@/lib/ads/business/editLedger";

export async function GET(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const { data: plan, error } = await supabase
      .from("campaign_plans")
      .select("*")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (error || !plan) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    return NextResponse.json({ plan });
  } catch (err) {
    console.error("[plans/get]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

export async function PATCH(request, { params }) {
  try {
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { id } = await params;
    const body = await request.json();
    const { plan_data: updates, status: newStatus, regenerate, edit_source: editSource } = body;

    // Fetch existing plan
    const { data: existing, error: fetchErr } = await supabase
      .from("campaign_plans")
      .select("id, plan_data, status, version, campaign_entity_id, conversation_id")
      .eq("id", id)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !existing) {
      return NextResponse.json({ error: "Plan not found" }, { status: 404 });
    }

    const updatePayload = { updated_at: new Date().toISOString() };

    if (updates && typeof updates === "object") {
      // Special-case: user_overrides is an append-only audit log of moments where
      // the user picked their own value over Blot's recommendation. The client
      // sends a `_user_overrides_append` field instead of `user_overrides` so we
      // can read the existing array server-side and append atomically — avoiding
      // a race where two rapid edits both read a stale snapshot and the second
      // overwrites the first's append.
      const { _user_overrides_append, ...rest } = updates;
      updatePayload.plan_data = deepMergePlanData(existing.plan_data || {}, rest);
      if (Array.isArray(_user_overrides_append) && _user_overrides_append.length > 0) {
        const existingOverrides = Array.isArray(existing.plan_data?.user_overrides)
          ? existing.plan_data.user_overrides
          : [];
        updatePayload.plan_data.user_overrides = [...existingOverrides, ..._user_overrides_append];
      }
    }

    // Regenerate deterministic fields when requested
    if (regenerate?.length > 0 && updatePayload.plan_data) {
      const pd = updatePayload.plan_data;

      if (regenerate.includes("budget") || regenerate.includes("goal")) {
        const durationDays = pd.schedule?.duration_days || 14;
        const dailyCents = toDailyCents(pd.budget_cents || 5000, pd.budget_period || "daily", durationDays);
        pd.daily_budget_cents = dailyCents;
        pd.budget_tier = getBudgetTier(dailyCents);
        const metaObj = pd.objective?.startsWith("OUTCOME_") ? pd.objective : `OUTCOME_${pd.objective || "LEADS"}`;
        const adSetCount = getAdSetsFromPlan(pd).length || 1;

        // ── Fix #4: Recompute budget_display ──
        // ⚠️ NO THIRD ARGUMENT. formatBudgetDisplay has only ever taken (cents,
        // period); `durationDays` was passed here and silently ignored. The third
        // slot is now `currency`, so leaving it would have fed "14" to Intl.
        pd.budget_display = formatBudgetDisplay(pd.budget_cents, pd.budget_period);

        // ── Fix #5: Recompute refresh_cadence from new tier ──
        const tierDef = BUDGET_TIERS[pd.budget_tier] || BUDGET_TIERS.tier_0;
        pd.refresh_cadence = tierDef.refreshCadence;

        // ── Fix #2 & #3: Recompute success metrics from margin + per-order revenue ──
        // Break-even keys on the per-order revenue, NOT the true basket aov_cents.
        // Re-DERIVE it here so an edited unit price flows through: unit price by
        // default; a per-plan/measured override (Phase 2) would take precedence.
        // Keep the persisted revenue_per_order_cents in sync. planRevenuePerOrderCents
        // is the back-compat fallback for pre-split plans.
        const marginPercent = pd.margin_percent || null;
        const unitPriceCents =
          pd.price_cents
          ?? pd.source_inputs_snapshot?.price_cents
          ?? getPlanProduct(pd)?.price_cents
          ?? null;
        const aovCents =
          pd.revenue_per_order_override_cents
          ?? unitPriceCents
          ?? planRevenuePerOrderCents(pd);
        if (aovCents && aovCents > 0) pd.revenue_per_order_cents = aovCents;
        if (marginPercent && marginPercent > 0) {
          pd.success_metrics = pd.success_metrics || {};
          pd.success_metrics.target_roas = Math.round(calculateBreakEvenROAS(marginPercent) * 10) / 10;
        }
        if (aovCents && aovCents > 0 && marginPercent && marginPercent > 0) {
          pd.success_metrics = pd.success_metrics || {};
          // target_cpa_cents = the BUFFERED target (the field's canonical
          // meaning); break_even_cpa_cents = the max-tolerable ceiling. Writing
          // break-even into the "target" field here was the collision — the
          // dashboard and edit card read this as the target CPA.
          pd.success_metrics.target_cpa_cents = computeTargetCpa(aovCents, marginPercent);
          pd.success_metrics.break_even_cpa_cents = calculateBreakEvenCPA(aovCents, marginPercent);
        }
        // Downstream feasibility recompute keys on the max-tolerable break-even
        // CPA (not the buffered target) — same anchor proposePlanDocument uses.
        const targetCpaCents = pd.success_metrics?.break_even_cpa_cents
          || (aovCents && marginPercent ? calculateBreakEvenCPA(aovCents, marginPercent) : null);

        /**
         * Recompute the optimization event when the objective changes.
         *
         * ⚠️ THIS HELD AN EIGHTH COPY OF THE OBJECTIVE→EVENT MAP, and it ran
         * AFTER buildObjectiveUpdate had deliberately cleared the event — so the
         * unchecked row the owner was meant to see was immediately refilled by
         * the server with a default they never picked. For an upper-funnel
         * campaign that is harmless (there is no pixel conversion to get wrong).
         * For Sales and Leads it is the whole failure: the event decides what
         * Meta optimises toward, and a silent default is how a campaign ends up
         * chasing an event the pixel has never sent.
         *
         * So: upper-funnel gets its default from the shared source; Sales and
         * Leads stay null and the launch gate asks.
         */
        const blotObj = (pd.objective || "SALES").replace("OUTCOME_", "");
        let optimizationEvent = pd.optimization_event || null;
        if (regenerate.includes("goal")) {
          /**
           * ⚠️ EVERY OBJECTIVE IS TREATED THE SAME HERE, AND IT DID NOT USE TO BE.
           * Sales and Leads kept a legal event and cleared an illegal one, while
           * Traffic / Awareness / Engagement were handed defaultOptimizationEvent
           * unconditionally — twice, by this branch and by a second refill below.
           * So changing the objective to Traffic silently re-checked the row the
           * change had just cleared: the footer stayed complete, the ad-set card
           * showed a goal nobody chose, and upper-funnel campaigns behaved like a
           * different product from the two that ask.
           *
           * A delivery goal is a real decision — link clicks and landing page
           * views buy genuinely different traffic — so it gets the same clearing
           * rule. Push still falls back to the objective's default if the plan
           * reaches it unset, which keeps a never-edited plan launchable.
           */
          optimizationEvent =
            legalOptimizationEvent(blotObj, pd.optimization_event) === pd.optimization_event
              ? pd.optimization_event
              : null;
        }
        // For SALES: KEEP the optimization event the strategist/user already
        // decided (stored on the plan). A budget edit does NOT silently flip it —
        // that's the LLM's call, made once at build and honored here. We still
        // recompute projected weekly purchases/ATC so the brief's "why" reflects
        // the new budget; if the new budget no longer feeds the chosen event's
        // ~50/week, the viability recompute below surfaces that as a
        // learning-limited warning rather than overriding the decision.
        let weeklyPurchases = null;
        let weeklyAtc = null;
        if (blotObj === "SALES") {
          try {
            const impact = computeBudgetImpact({
              dailyCents: dailyCents, objectiveKey: metaObj,
              priceCents: aovCents, marginPercent,
              industryCategory: pd.industry || null,
              // Plan already has cascade-resolved benchmarks persisted from
              // intake. Reusing them keeps the projected numbers calibrated to
              // the same figures the user saw at intake time.
              resolvedBenchmarks: pd.resolved_benchmarks || null,
            });
            weeklyPurchases = Math.round(impact.estimatedWeeklyEvents || 0);
            weeklyAtc = Math.round(weeklyPurchases * 4);
          } catch { /* keep current event + null projections if computation fails */ }
        }
        pd.optimization_event = optimizationEvent;

        // ── Fix #1: Recompute optimization_event_detail ──
        if (blotObj === "SALES" && weeklyPurchases != null) {
          pd.optimization_event_detail = {
            chosen: optimizationEvent,
            reason: optimizationEvent === "PURCHASE" ? "sufficient_volume" : "insufficient_purchase_volume",
            weekly_purchases: weeklyPurchases,
            weekly_atc: weeklyAtc,
            switched_from_purchase: optimizationEvent === "ADD_TO_CART",
          };
        } else if (blotObj !== "SALES") {
          pd.optimization_event_detail = {
            chosen: optimizationEvent,
            reason: `${blotObj} objective`,
            weekly_purchases: null,
            weekly_atc: null,
            switched_from_purchase: false,
          };
        }

        pd.viability = learningPhaseViabilityCheck({
          dailyBudgetCents: dailyCents,
          targetCpaCents,
          adSetCount,
          metaObjective: metaObj,
          industryCategory: pd.industry || null,
          brandKit: { industry: pd.industry },
          // Same resolved benchmarks the predictions recompute uses below —
          // keeps viability and predictions consistent on plan edits.
          resolvedBenchmarks: pd.resolved_metrics
            ? { cpmCents: pd.resolved_metrics.cpmCents, ctrPct: pd.resolved_metrics.ctrPct, cvrPct: pd.resolved_metrics.cvrPct }
            : null,
          // Honor the user's intake-time conflict acknowledgment so plan
          // edits don't suddenly start recommending Leads for a campaign
          // they explicitly said is a product campaign.
          businessModelOverride: pd.business_model_override || pd.business_model_used || null,
        });
        updatePayload.viability = pd.viability;

        /**
         * Recompute predictions if resolved_metrics are stored.
         *
         * ⚠️ THIS USED TO BE A SECOND, INDEPENDENT OPINION, and it disagreed with
         * the first. `predictions` recomputes here from `resolved_metrics`, while
         * `hypothesis.profitability_verdict` was computed once at build from
         * `expected_bands` — two different benchmark sets on one plan. Live
         * 2026-08-19: resolved said CTR 0.55% / CVR 2% / CPM $21 and returned
         * "red" at 0.68 ROAS; the bands said CTR 1.2% / CVR 4% / CPM $18 and
         * returned "tight" at 1.4. Nothing reconciled them, so the number the
         * owner believed was whichever surface happened to render.
         *
         * ⚠️ AND IT PRICED EVERY CONVERSION AS A SALE. Passing `aovCents` here
         * books a lead at the product's full price. The value of a result comes
         * from what the result IS — see valuePerResult.js.
         */
        if (pd.resolved_metrics) {
          const econ = pd.hypothesis?.expected_unit_economics || null;
          // The hypothesis already resolved this at build, with the objective and
          // whatever the owner had said about close rates in hand. Reusing it is
          // what makes the two blocks agree; recomputing it here from scratch is
          // what made them disagree.
          const resultValueCents = econ && "value_per_result_cents" in econ
            ? econ.value_per_result_cents
            : valuePerResult({
                objective: pd.objective,
                aovCents,
                leadValueCents: pd.lead_value_cents ?? null,
                closeRatePct: pd.close_rate_pct ?? null,
              }).cents;
          pd.predictions = computeProfitabilityCheck({
            valuePerResultCents: resultValueCents,
            marginPercent,
            cpmCents: pd.resolved_metrics.cpmCents,
            ctrPct: pd.resolved_metrics.ctrPct,
            cvrPct: pd.resolved_metrics.cvrPct,
            dailyBudgetCents: dailyCents,
            durationDays,
          });
          // ⚠️ SAY WHICH INPUTS PRODUCED THIS, so a disagreement with the
          // hypothesis is visible instead of silent. Two blocks that quietly
          // used different benchmarks is how three verdicts shipped on one plan.
          pd.predictions_inputs = {
            source: "resolved_metrics",
            cpm_cents: pd.resolved_metrics.cpmCents,
            ctr_pct: pd.resolved_metrics.ctrPct,
            cvr_pct: pd.resolved_metrics.cvrPct,
            value_per_result_cents: resultValueCents,
          };
        }

        // Recompute creative capacity with projected CPA
        const projectedCpaCents = pd.predictions?.projectedConversions > 0
          ? Math.round(pd.predictions.totalSpendCents / pd.predictions.projectedConversions)
          : targetCpaCents;
        pd.creative_capacity = computeCreativeCapacity({
          dailyBudgetCents: dailyCents,
          targetCpaCents: projectedCpaCents || targetCpaCents,
          adSetCount,
          optimizationEvent,
          durationDays,
        });

        // Recompute learning phase
        pd.learning_phase = buildLearningPhase({
          dailyBudgetCents: dailyCents,
          targetCpaCents,
          adSetCount,
          optimizationEvent,
          durationDays,
          predictions: pd.predictions,
        });

        // Recompute decision_whys with fresh data
        pd.decision_whys = buildDecisionWhys({
          objective: pd.objective,
          optimizationEventDetail: pd.optimization_event_detail,
          viability: pd.viability,
          structure: { ad_sets: getAdSetsFromPlan(pd) },
          audienceConfig: null,
          dailyBudgetCents: dailyCents,
          targetCpaCents,
          creativeCapacity: pd.creative_capacity,
          refreshCadence: pd.refresh_cadence,
          predictions: pd.predictions,
        });

        // Recompute game plan — Phase 4D: pass target_cpa_cents, expected_cpa_cents,
        // objective so scaling_rules and pausing_rules recompute when break-even
        // shifts (margin/AOV edits) or objective changes.
        const audienceStrategy = deriveAudienceStrategy(getAdSetsFromPlan(pd));
        pd.game_plan = buildGamePlan({
          durationDays,
          userExperienceLevel: pd.user_experience_level || "new",
          audienceStrategy,
          optimizationEvent,
          hasPixel: false,
          targetCpaCents,
          expectedCpaCents: pd.expected_cpa_cents || null,
          objective: metaObj,
        });
      }

      // Recompute campaign structure — Phase 4 single-campaign model.
      // The old multi-campaign builder (ABO test + CBO scale) is gone; plans
      // now use a single Advantage+ campaign with 1-2 ad sets, built via
      // routeObjective. This branch does a best-effort regeneration of the
      // ad_sets array only — full plan regeneration lives in prefillPlanFields
      // (Phase 7 wiring). Structure_decision + budget_type are set to
      // Advantage+ defaults to keep downstream consumers happy.
      //
      // This rebuild is the DEGRADED (cohort:null) path. The rethink drives
      // structural follow-ons as SUGGESTIONS instead — so skip the silent
      // rebuild for every strategic edit EXCEPT an objective change (which needs
      // a rebuild to stay pushable — buildObjectiveUpdate only rewrites the
      // objective field, not the ad-set shape/event).
      const skipDegradedStructure = shouldSkipDegradedStructureRegen(existing.plan_data, pd);
      if (skipDegradedStructure) {
        console.info(`[restrategize] planId=${id} skipped degraded structure recompute (rethink drives it)`);
      }
      if (regenerate.includes("structure") && !skipDegradedStructure) {
        const durationDays = pd.schedule?.duration_days || 14;
        const dailyCents = toDailyCents(pd.budget_cents || 5000, pd.budget_period || "daily", durationDays);
        const metaObj = pd.objective?.startsWith("OUTCOME_") ? pd.objective : `OUTCOME_${pd.objective || "LEADS"}`;
        const structure = buildCampaignStructure({
          budgetCents: dailyCents,
          objective: metaObj,
          businessProfile: { isColdStart: false },
          audienceConfig: null,
        });
        // Canonical source of truth is campaigns[]. buildCampaignStructure
        // returns the legacy ad-set shape (audience_type/role, optimization_goal);
        // map it onto the canonical shape (audience_role; optimization_goal is
        // derived at push, never stored) and preserve per-ad-set creative_brief /
        // kill_rules / refresh_cadence from the existing campaign by index so a
        // budget/objective edit doesn't wipe creative direction. getCampaignsFromPlan
        // synthesizes a single combined campaign for legacy plans that have no
        // campaigns[] yet, so this always writes the canonical shape.
        const prevCampaigns = getCampaignsFromPlan(pd);
        const prevAdSets = prevCampaigns[0]?.ad_sets || [];
        const canonicalAdSets = structure.ad_sets.map((leg, i) => {
          const prev = prevAdSets[i] || {};
          return {
            ...prev,
            name: leg.name ?? prev.name,
            audience_role: getAdSetAudienceRole(leg),
            targeting: leg.targeting ?? prev.targeting,
            // A rebuild may not pick the conversion event for Sales/Leads — the
            // owner does, and an objective change deliberately leaves it null.
            // One copy of that rule, in resolveOptimization.
            optimization_event: mergedAdSetEvent(metaObj, leg.optimization_event, prev.optimization_event),
            budget_split_pct: leg.budget_split_pct ?? prev.budget_split_pct,
            budget_cents: leg.budget_cents ?? prev.budget_cents,
          };
        });
        pd.campaigns = [
          { ...(prevCampaigns[0] || {}), ad_sets: canonicalAdSets },
          ...prevCampaigns.slice(1),
        ];
        delete pd.ad_sets; // canonical campaigns[] is the only ad-set store now
        pd.structure_decision = {
          structure: structure.campaignType,
          reasoning: structure.reasoning,
        };
        pd.budget_type = { type: "daily", reasoning: "CBO with Advantage+ campaign budget" };
      }
    }

    if (newStatus) {
      updatePayload.status = newStatus;
    }

    // Reset approval when a chat edit (or any PATCH) materially changes the
    // plan. The user has already eyeballed the approved numbers — if budget,
    // audience type, objective, etc. shifts under them, they need to walk the
    // wizard again. Pushed plans never reset; post-launch edits flow through
    // the version-bump audit path below.
    if (updatePayload.plan_data
        && existing.status !== "draft"
        && existing.status !== "pushed") {
      const { requires } = planRequiresReapproval(existing.plan_data || {}, updatePayload.plan_data);
      if (requires) {
        updatePayload.status = "draft";
      }
    }

    // Sync campaign entity status when status changes (after the reset above).
    // A pushed plan's campaign is PAUSED in Meta as a draft (never live) — matching
    // the push route; only go-live flips it to "live" and stamps went_live_at. Mapping
    // pushed→live here would set live with a null went_live_at and break the
    // in_meta_drafts-vs-paused tiebreaker the overview reads.
    if (updatePayload.status && existing.campaign_entity_id) {
      const campaignStatus = { draft: "draft", approved: "approved", creatives_approved: "approved", pushed: "paused" }[updatePayload.status];
      if (campaignStatus) {
        await supabase
          .from("campaigns")
          .update({ status: campaignStatus })
          .eq("id", existing.campaign_entity_id);
      }
    }

    // Version bump + audit for post-launch plans only
    const isLaunched = existing.status !== "draft";
    let versionBump = { shouldBump: false, trigger: null };

    if (isLaunched && updatePayload.plan_data) {
      versionBump = checkVersionBump(existing.plan_data, updatePayload.plan_data);
      if (versionBump.shouldBump) {
        updatePayload.version = (existing.version || 1) + 1;
      }
    }

    const { data: plan, error: updateErr } = await supabase
      .from("campaign_plans")
      .update(updatePayload)
      .eq("id", id)
      .eq("user_id", user.id)
      .select("*")
      .single();

    if (updateErr) {
      console.error("[plans/patch]", updateErr);
      return NextResponse.json({ error: "Failed to update plan" }, { status: 500 });
    }

    // Write audit entries for post-launch plans
    if (isLaunched && updates) {
      const changedFields = Object.keys(updates);
      if (versionBump.shouldBump) {
        await appendAuditEntry(supabase, id, {
          action: "version_bump",
          version: plan.version,
          trigger: versionBump.trigger,
          action_type: "user_edit",
          by: "user",
          source: "ui",
          snapshot: buildStrategicSnapshot(plan.plan_data),
        });
      }
      await appendAuditEntry(supabase, id, {
        action: "plan_updated",
        reason: `Changed: ${changedFields.join(", ")}`,
        trigger: versionBump.trigger || "user_edit",
        action_type: "user_edit",
        by: "user",
        source: "ui",
      });
    }

    // Manual strategic edit → append to the edit LEDGER instead of firing a Blot
    // turn. The ledger accumulates edits; the user reanalyzes on demand from the
    // ledger card in chat (Re-review). Chat-origin edits are skipped — they
    // already surface the rethink on the propose_plan_edit card. Non-fatal.
    let editLedger = null;
    if (
      editSource !== "chat" &&
      existing.conversation_id &&
      updates &&
      updatePayload.plan_data &&
      hasStrategicEdit(existing.plan_data || {}, updatePayload.plan_data)
    ) {
      try {
        const { data: conv } = await supabase
          .from("conversations")
          .select("metadata")
          .eq("id", existing.conversation_id)
          .maybeSingle();
        const merged = mergeLedger(conv?.metadata?.edit_ledger || null, existing.plan_data || {}, updatePayload.plan_data);
        editLedger = { plan_id: id, updated_at: new Date().toISOString(), ...merged };
        await supabase
          .from("conversations")
          .update({ metadata: { ...(conv?.metadata || {}), edit_ledger: editLedger } })
          .eq("id", existing.conversation_id);
        console.info(`[ledger] planId=${id} appended — ${editLedger.entries.length} pending edit(s)`);
      } catch (e) {
        console.warn(`[ledger] planId=${id} append failed: ${e?.message}`);
      }
    }

    return NextResponse.json({ plan, edit_ledger: editLedger });
  } catch (err) {
    console.error("[plans/patch]", err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

/**
 * Recursively merge `updates` into `base`, preserving sibling fields inside
 * nested objects. Arrays and primitives in `updates` overwrite the value in
 * `base` (no array concatenation — that's the caller's job, e.g. user_overrides
 * is appended client-side before being passed in).
 */
function deepMergePlanData(base, updates) {
  if (base == null || typeof base !== "object" || Array.isArray(base)) {
    return updates;
  }
  if (updates == null || typeof updates !== "object" || Array.isArray(updates)) {
    return updates;
  }
  const result = { ...base };
  for (const [key, value] of Object.entries(updates)) {
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      result[key] &&
      typeof result[key] === "object" &&
      !Array.isArray(result[key])
    ) {
      result[key] = deepMergePlanData(result[key], value);
    } else {
      result[key] = value;
    }
  }
  return result;
}
