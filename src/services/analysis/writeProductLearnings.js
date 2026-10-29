/**
 * Write product learnings from a campaign checkpoint or early pause.
 *
 * Triggered at:
 *   - strategy_decision checkpoint (day 14) — preliminary (blot_assessment: "in_progress")
 *   - wrap_up checkpoint — final (blot_assessment: "complete")
 *   - Early pause with 5+ days of data — final (blot_assessment: "complete_early_stop")
 *
 * Reads test_evaluations for winner/loser ads, maps back to creative angles
 * via loadLaunchedAds, computes actual vs projected metrics, and
 * trajectory (CPA/ROAS change) vs previous product_learnings for same product.
 *
 * Upserts: preliminary row gets updated to final when wrap_up fires.
 */

import { aggregateActualMetrics } from "@/services/analysis/aggregateActualMetrics";
import { profileForObjective } from "@/services/analysis/onDemand/objectiveProfiles";
import { meetsLearningFloor } from "@/services/analysis/onDemand/gatherFacts";
import { getAdSetsFromPlan, getAdSetAudienceRole } from "@/lib/ads/draft/getCampaignsFromPlan";
import { writeCampaignKnowledge } from "@/services/analysis/writeCampaignKnowledge";
import { loadLaunchedAds } from "@/services/metaAds/loadLaunchedAds";

// test_evaluations.variations is stored JSON-stringified; parse defensively so a malformed
// row degrades to [] instead of throwing the whole crystallization.
function safeParseArray(str) {
  try {
    const v = JSON.parse(str);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

/**
 * When the campaign started: the launch Blot pushed (game_plan), or the start date Meta reports for
 * a campaign built outside Blot (importedPlan keeps it under schedule).
 */
export function planLaunchDate(planData) {
  return planData?.game_plan?.launch_date || planData?.schedule?.start_date || null;
}

/**
 * @param {object} adminClient — Supabase admin/service client
 * @param {object} params
 * @param {string} params.userId
 * @param {object} params.plan — full campaign_plans row
 * @param {string} params.trigger — "strategy_decision" | "wrap_up" | "early_pause"
 * @param {object} [params.liveOverrides] — config vector + learning status derived
 *   from the live campaign (deriveLiveOverrides), used as a FALLBACK to fill fields
 *   a sparse/inferred plan_data leaves null. plan_data always wins when present.
 * @param {object} [params.creative] — confound-aware creative genome capture
 *   (buildCreativeLearning): { winning_angles, losing_angles, creative_insights }.
 *   When present it REPLACES the legacy test_evaluations→angle read (which never
 *   matched: wrong join key + a column that doesn't exist).
 */
export async function writeProductLearnings(adminClient, { userId, plan, trigger, liveOverrides = null, creative = null }) {
  const planData = plan.plan_data || {};
  const ov = liveOverrides || {};
  const launchDate = planLaunchDate(planData);

  if (!launchDate) return;

  const launchDateStr = launchDate.split("T")[0];
  const campaignId = plan.campaign_id;

  // Resolve the objective profile so actuals are recorded for THIS objective's
  // result event (purchases / leads / installs / reach / engagement), not just Sales.
  const objective = planData.objective || ov.objective || null;
  const profile = profileForObjective(objective);

  // 1. Aggregate actual metrics from launch to now — objective-complete.
  const actual = await aggregateActualMetrics(adminClient, userId, campaignId, launchDateStr, profile);
  // The authoritative record floor, on the actuals we're about to write: real
  // delivery + enough days for every objective, plus enough results for a
  // conversion objective (so a cost-per-result off <10 events is never stored).
  if (!meetsLearningFloor(actual, profile)) return;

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

  // 4. Winning/losing angles + creative_insights.
  // Preferred: the confound-aware genome capture (params.creative), computed from
  // the live per-ad data and joined correctly by meta_ad_id. Legacy fallback: the
  // test_evaluations read below (kept for the cron path; empty until an evaluator
  // populates that table).
  let winningAngles = creative?.winning_angles || [];
  let losingAngles = creative?.losing_angles || [];

  // Ad-set-level eval still drives audience_insights; fetch it regardless.
  const { data: evals } = await adminClient
    .from("test_evaluations")
    .select("level, winner_entity_id, winner_reason, variations, status, evaluated_at")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .in("level", ["ad", "adset"])
    .order("evaluated_at", { ascending: false });

  // The on-demand analyzer writes ONE ad-level eval row PER AD SET (chi-square is scored
  // within a set), so take the winners across ALL of them — a single `.find` would keep
  // only one set's winner and silently drop the rest.
  const adEvals = (evals || []).filter((e) => e.level === "ad");
  const latestAdSetEval = (evals || []).find((e) => e.level === "adset");
  // evals is ordered evaluated_at desc, so the first ad-level row is the most recent —
  // used only for the legacy creative_insights fallback when no genome capture exists.
  const latestAdEval = adEvals[0] || null;

  if (!creative && adEvals.length > 0) {
    const winnerIds = new Set();
    const entityIdSet = new Set();
    for (const ev of adEvals) {
      if (ev.winner_entity_id) winnerIds.add(ev.winner_entity_id);
      const variations = typeof ev.variations === "string" ? safeParseArray(ev.variations) : (ev.variations || []);
      for (const v of variations) if (v?.id) entityIdSet.add(v.id);
    }

    // Map the evaluated Meta ads back to the angle each was built to test.
    // ⚠️ This read generated_ads.angle — a column that does not exist — matched against the
    // row id rather than the Meta ad id, so it never found an angle.
    const entityIds = [...entityIdSet];
    if (entityIds.length > 0) {
      const launched = await loadLaunchedAds(adminClient, userId, { metaAdIds: entityIds });
      const winnerAngles = new Set();
      const loserAngles = new Set();
      for (const ad of launched) {
        const angle = ad.creative?.angle || ad.strategy?.angle_label || null;
        if (!angle) continue;
        if (winnerIds.has(ad.meta_ad_id)) winnerAngles.add(angle);
        else loserAngles.add(angle);
      }
      winningAngles = [...winnerAngles];
      // Only count as "losing" if not also a winner
      losingAngles = [...loserAngles].filter((a) => !winnerAngles.includes(a));
    }
  }

  // Ad-set-level winners — used for audience_insights (Phase 4C).
  // Maps Meta winner_entity_id → audience_type via plan_data.ad_sets[i].meta_adset_id
  // (persisted during push).
  const audienceInsights = buildAudienceInsights(latestAdSetEval, planData);

  // 5. Resolve product — prefer the plan's own product id (v5 product_focus or a
  // flat product_id), then the campaign entity row, then fall back to matching
  // plan_data.product_name to the products table. The id is far more reliable
  // than a name ilike.
  let productId = planData.product_focus?.product_id || planData.product_id || null;
  const productName = planData.product_focus?.name || planData.product_name || null;
  // Inferred plans (meta_inferred generator, imported campaigns) carry NO product
  // fields in plan_data at all — the dogfood learning row landed with
  // product_id null and was invisible to the product-scoped read-back. The
  // campaigns entity row is the durable linkage for those.
  if (!productId && plan.campaign_entity_id) {
    const { data: campaignEntity } = await adminClient
      .from("campaigns")
      .select("product_id")
      .eq("id", plan.campaign_entity_id)
      .maybeSingle();
    productId = campaignEntity?.product_id || null;
  }
  if (!productId && productName) {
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

  // 7b. How many creatives this plan launched (one creative can be several Meta ads).
  let creativeCount = null;
  const launchedForPlan = await loadLaunchedAds(adminClient, userId, { planIds: [plan.id] });
  if (launchedForPlan.length) {
    creativeCount = new Set(launchedForPlan.map((a) => a.ad_index ?? a.meta_ad_id)).size;
  }

  // 8. Build the learnings row
  const learningsRow = {
    user_id: userId,
    product_id: productId,
    plan_id: plan.id,
    campaign_id: campaignId,
    ad_platform: "meta",
    campaign_number: campaignNumber,
    daily_budget_cents: planData.daily_budget_cents || ov.daily_budget_cents || null,
    duration_days: planData.schedule?.duration_days || ov.duration_days || null,
    objective: planData.objective || ov.objective || null,
    optimization_event: planData.optimization_event || ov.optimization_event || null,
    ad_set_count: getAdSetsFromPlan(planData).length || ov.ad_set_count || null,
    creative_count: creativeCount,
    placement_categories: null,
    winning_angles: winningAngles.length > 0 ? winningAngles : null,
    losing_angles: losingAngles.length > 0 ? losingAngles : null,
    audience_insights: audienceInsights,
    // Rich, graded per-ad-set observations when we have them; else the legacy
    // one-line summary from test_evaluations.
    creative_insights: creative?.creative_insights || (latestAdEval ? {
      winner_reason: latestAdEval.winner_reason,
      eval_status: latestAdEval.status,
      variation_count: (typeof latestAdEval.variations === "string"
        ? JSON.parse(latestAdEval.variations) : latestAdEval.variations || []).length,
    } : null),
    actual_metrics: {
      // Universal delivery — real for every objective.
      spend_cents: actual.spend_cents,
      impressions: actual.impressions,
      reach: actual.reach,
      clicks: actual.clicks,
      link_clicks: actual.link_clicks,
      conversion_value_cents: actual.conversion_value_cents,
      cpm_cents: actual.cpm_cents,
      cpc_cents: actual.cpc_cents,
      ctr_pct: actual.ctr_pct,
      frequency: actual.frequency,
      // Objective-driven headline — this objective's own result event, named + costed.
      result_type: actual.result_type,
      result_count: actual.result_count,
      cost_per_result_cents: actual.cost_per_result_cents,
      cvr_pct: actual.cvr_pct,
      roas: actual.roas,
      // Back-compat aliases (now objective-correct): cpa_cents = cost per result,
      // conversions = the objective's result count.
      cpa_cents: actual.cpa_cents,
      conversions: actual.conversions,
      // Per-event counts for cross-objective / funnel reads.
      purchases: actual.purchases,
      leads: actual.leads,
      installs: actual.installs,
      engagement: actual.engagement,
      landing_page_views: actual.landing_page_views,
      days_with_data: actual.days_with_data,
      // Meta's learning-phase status — drives confidence weighting in
      // applyProductLearnings (Phase 4C). Comes from the live ad sets via
      // liveOverrides (the analyzer's real read); the old plan_data._learningStatus
      // mirror was never written, so it's gone.
      learning_status: ov.learning_status || null,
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

  // 10. Copy the settled learning into campaign_knowledge — de-identified, no
  // user_id, so it outlives the account and can be read by other accounts that
  // have no history of their own. A no-op for provisional (in_progress) writes.
  await writeCampaignKnowledge(adminClient, { userId, plan, learning: learningsRow });
}

/**
 * Build audience_insights JSONB from ad-set-level test_evaluations.
 *
 * Maps Meta winner_entity_id → audience_type via the persisted
 * plan_data.campaigns[].ad_sets[].meta_adset_id mapping written at push time.
 * Returns null when no mapping exists (pre-4C campaigns) or no adset-level
 * evaluation has run.
 */
export function buildAudienceInsights(adSetEval, planData) {
  if (!adSetEval) return null;

  // Flatten all ad sets across multi-campaign plans into a single lookup
  const adSetLookup = new Map();
  const campaigns = planData.campaigns || [{ ad_sets: planData.ad_sets || [] }];
  for (const c of campaigns) {
    for (const as of (c.ad_sets || [])) {
      if (as.meta_adset_id) {
        adSetLookup.set(as.meta_adset_id, {
          audience_type: getAdSetAudienceRole(as),
          name: as.name || null,
          targeting: as.targeting || null,
          optimization_event: as.optimization_event || null,
        });
      }
    }
  }

  if (adSetLookup.size === 0) return null;

  const variations = typeof adSetEval.variations === "string"
    ? JSON.parse(adSetEval.variations)
    : (adSetEval.variations || []);

  const winnerIds = new Set();
  if (adSetEval.winner_entity_id) winnerIds.add(adSetEval.winner_entity_id);

  const winningAudiences = [];
  const losingAudiences = [];

  for (const v of variations) {
    const meta = adSetLookup.get(v.id);
    if (!meta) continue; // Unknown ad set — no mapping, skip
    const bucket = {
      meta_adset_id: v.id,
      audience_type: meta.audience_type,
      name: meta.name,
      cpa_cents: v.cpa_cents || null,
      conversions: v.conversions || 0,
      impressions: v.impressions || 0,
      ctr_pct: v.ctr || null,
    };
    if (winnerIds.has(v.id)) {
      winningAudiences.push(bucket);
    } else {
      losingAudiences.push(bucket);
    }
  }

  if (winningAudiences.length === 0 && losingAudiences.length === 0) return null;

  return {
    winning_audiences: winningAudiences,
    losing_audiences: losingAudiences,
    eval_status: adSetEval.status,
    evaluated_at: adSetEval.evaluated_at || null,
  };
}

export function buildNextRecommendation(assessment, variance, winningAngles, losingAngles) {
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
