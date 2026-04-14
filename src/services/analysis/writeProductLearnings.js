/**
 * Write product learnings from a campaign checkpoint or early pause.
 *
 * Triggered at:
 *   - strategy_decision checkpoint (day 14) — preliminary (blot_assessment: "in_progress")
 *   - wrap_up checkpoint — final (blot_assessment: "complete")
 *   - Early pause with 5+ days of data — final (blot_assessment: "complete_early_stop")
 *
 * Reads test_evaluations for winner/loser ads, maps back to creative angles
 * via creative_experiments, computes actual vs projected metrics, and
 * trajectory (CPA/ROAS change) vs previous product_learnings for same product.
 *
 * Upserts: preliminary row gets updated to final when wrap_up fires.
 */

import { aggregateActualMetrics } from "@/services/analysis/evaluateCheckpoints";

/**
 * @param {object} adminClient — Supabase admin/service client
 * @param {object} params
 * @param {string} params.userId
 * @param {object} params.plan — full campaign_plans row
 * @param {string} params.trigger — "strategy_decision" | "wrap_up" | "early_pause"
 */
export async function writeProductLearnings(adminClient, { userId, plan, trigger }) {
  const planData = plan.plan_data || {};
  const gamePlan = planData.game_plan || {};

  if (!gamePlan.launch_date) return;

  const launchDateStr = gamePlan.launch_date.split("T")[0];
  const campaignId = plan.campaign_id;

  // 1. Aggregate actual metrics from launch to now
  const actual = await aggregateActualMetrics(adminClient, userId, campaignId, launchDateStr);
  if (actual.days_with_data < 3) return; // not enough data to learn from

  // 2. Read projected metrics
  const projected = planData.predictions || {};

  // 3. Compute variance
  const variance = {};
  if (projected.breakEvenCpaCents && actual.cpa_cents) {
    variance.cpa_pct = Math.round(((actual.cpa_cents - projected.breakEvenCpaCents) / projected.breakEvenCpaCents) * 100);
  }
  if (projected.projectedRoas && actual.roas) {
    variance.roas_pct = Math.round(((actual.roas - projected.projectedRoas) / projected.projectedRoas) * 100);
  }
  if (projected.projectedConversions && actual.conversions) {
    variance.conversions_pct = Math.round(((actual.conversions - projected.projectedConversions) / projected.projectedConversions) * 100);
  }

  // 4. Read test_evaluations for winning/losing ads
  const { data: evals } = await adminClient
    .from("test_evaluations")
    .select("level, winner_entity_id, winner_reason, variations, status")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("level", "ad")
    .order("evaluated_at", { ascending: false })
    .limit(1);

  const latestEval = evals?.[0];
  let winningAngles = [];
  let losingAngles = [];

  if (latestEval) {
    const variations = typeof latestEval.variations === "string"
      ? JSON.parse(latestEval.variations)
      : (latestEval.variations || []);

    const winnerIds = new Set();
    if (latestEval.winner_entity_id) winnerIds.add(latestEval.winner_entity_id);

    // Map ad entity IDs back to creative angles via generated_ads → creative_experiments
    const entityIds = variations.map((v) => v.id).filter(Boolean);
    if (entityIds.length > 0) {
      const { data: adRows } = await adminClient
        .from("generated_ads")
        .select("id, angle, experiment_id")
        .in("id", entityIds);

      if (adRows) {
        const winnerAngles = new Set();
        const loserAngles = new Set();
        for (const ad of adRows) {
          if (!ad.angle) continue;
          if (winnerIds.has(ad.id)) {
            winnerAngles.add(ad.angle);
          } else {
            loserAngles.add(ad.angle);
          }
        }
        winningAngles = [...winnerAngles];
        // Only count as "losing" if not also a winner
        losingAngles = [...loserAngles].filter((a) => !winnerAngles.includes(a));
      }
    }
  }

  // 5. Resolve product — match plan_data.product_name to products table
  let productId = null;
  const productName = planData.product_name || null;
  if (productName) {
    const { data: product } = await adminClient
      .from("products")
      .select("id")
      .eq("user_id", userId)
      .ilike("title", productName)
      .limit(1)
      .maybeSingle();
    productId = product?.id || null;
  }

  // 6. Count previous learnings for campaign_number + compute trajectory
  const prevQuery = adminClient
    .from("product_learnings")
    .select("id, actual_metrics, blot_assessment")
    .eq("user_id", userId)
    .eq("blot_assessment", "complete")
    .order("created_at", { ascending: false });

  // Prefer matching by product_id, fall back to plan_id uniqueness
  if (productId) {
    prevQuery.eq("product_id", productId);
  } else {
    // No product match — just count user's total learnings
    prevQuery.limit(1);
  }

  const { data: prevLearnings } = await prevQuery;
  const prevCompleted = (prevLearnings || []).filter((l) => l.blot_assessment === "complete");
  const campaignNumber = prevCompleted.length + 1;

  // Trajectory: compare to most recent completed learning
  let cpaChangePct = null;
  let roasChangePct = null;
  const prevLatest = prevCompleted[0];
  if (prevLatest?.actual_metrics) {
    const prevCpa = prevLatest.actual_metrics.cpa_cents;
    const prevRoas = prevLatest.actual_metrics.roas;
    if (prevCpa && actual.cpa_cents && prevCpa > 0) {
      cpaChangePct = Math.round(((actual.cpa_cents - prevCpa) / prevCpa) * 100);
    }
    if (prevRoas && actual.roas && prevRoas > 0) {
      roasChangePct = Math.round(((actual.roas - prevRoas) / prevRoas) * 100);
    }
  }

  // 7. Determine assessment status
  const blotAssessment = trigger === "strategy_decision" ? "in_progress"
    : trigger === "early_pause" ? "complete_early_stop"
    : "complete";

  // 8. Build the learnings row
  const learningsRow = {
    user_id: userId,
    product_id: productId,
    plan_id: plan.id,
    campaign_id: campaignId,
    ad_platform: "meta",
    campaign_number: campaignNumber,
    daily_budget_cents: planData.daily_budget_cents || null,
    duration_days: planData.schedule?.duration_days || null,
    objective: planData.objective || null,
    optimization_event: planData.optimization_event || null,
    ad_set_count: planData.ad_sets?.length || null,
    creative_count: null, // could query generated_ads count if needed
    placement_categories: null,
    winning_angles: winningAngles.length > 0 ? winningAngles : null,
    losing_angles: losingAngles.length > 0 ? losingAngles : null,
    audience_insights: null, // future: extract from ad_set-level test_evaluations
    creative_insights: latestEval ? {
      winner_reason: latestEval.winner_reason,
      eval_status: latestEval.status,
      variation_count: (typeof latestEval.variations === "string"
        ? JSON.parse(latestEval.variations) : latestEval.variations || []).length,
    } : null,
    actual_metrics: {
      spend_cents: actual.spend_cents,
      impressions: actual.impressions,
      clicks: actual.clicks,
      conversions: actual.conversions,
      conversion_value_cents: actual.conversion_value_cents,
      cpa_cents: actual.cpa_cents,
      roas: actual.roas,
      ctr_pct: actual.ctr_pct,
      cpm_cents: actual.cpm_cents,
      days_with_data: actual.days_with_data,
    },
    projected_metrics: {
      projected_conversions: projected.projectedConversions || null,
      projected_roas: projected.projectedRoas || null,
      projected_revenue_cents: projected.projectedRevenueCents || null,
      break_even_cpa_cents: projected.breakEvenCpaCents || null,
      break_even_roas: projected.breakEvenRoas || null,
      total_spend_cents: projected.totalSpendCents || null,
    },
    variance,
    cpa_change_pct: cpaChangePct,
    roas_change_pct: roasChangePct,
    blot_assessment: blotAssessment,
    blot_next_recommendation: buildNextRecommendation(blotAssessment, variance, winningAngles, losingAngles),
    total_spend_cents: actual.spend_cents,
  };

  // 9. Upsert: if a preliminary row exists for this plan, update it; otherwise insert
  const { data: existingRow } = await adminClient
    .from("product_learnings")
    .select("id")
    .eq("plan_id", plan.id)
    .eq("user_id", userId)
    .maybeSingle();

  if (existingRow) {
    await adminClient
      .from("product_learnings")
      .update(learningsRow)
      .eq("id", existingRow.id);
  } else {
    await adminClient
      .from("product_learnings")
      .insert(learningsRow);
  }
}

function buildNextRecommendation(assessment, variance, winningAngles, losingAngles) {
  const parts = [];

  if (assessment === "complete_early_stop") {
    parts.push("Campaign stopped early.");
  }

  if (winningAngles.length > 0) {
    parts.push(`Winning angles: ${winningAngles.join(", ")}. Double down on these next campaign.`);
  }
  if (losingAngles.length > 0) {
    parts.push(`Losing angles: ${losingAngles.join(", ")}. Avoid or rework.`);
  }

  if (variance.cpa_pct !== undefined) {
    if (variance.cpa_pct > 30) {
      parts.push("CPA was significantly above target. Consider tighter targeting or higher-converting creative.");
    } else if (variance.cpa_pct < -20) {
      parts.push("CPA was below target. Scale budget on next campaign.");
    }
  }

  if (variance.roas_pct !== undefined) {
    if (variance.roas_pct < -30) {
      parts.push("ROAS was well below projections. Review offer and landing page.");
    } else if (variance.roas_pct > 20) {
      parts.push("ROAS exceeded projections. Increase budget and test new angles.");
    }
  }

  return parts.length > 0 ? parts.join(" ") : "Continue with current strategy.";
}
