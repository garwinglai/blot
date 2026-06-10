/**
 * Daily analyzer cron — runs the 9-pass diagnostic + LLM analyst across
 * every active campaign and writes ad_outcomes + notifications when
 * confidence ≥ 90%.
 *
 * Auth: requires Bearer CRON_SECRET on the GET (matches existing cron
 * routes). POST is reserved for a future "manual trigger" path that may
 * need different auth.
 *
 * Per-campaign flow:
 *   1. runCampaignSnapshot      ← deterministic metrics
 *   2. (TODO) generateThresholds — fetched/cached; for v1 we pass null
 *   3. runAnalysisPasses         ← 9-pass orchestrator
 *   4. runAnalystLlm             ← Layer 2 synthesis
 *   5. validateAnalystOutput     ← Layer 3 guardrails
 *   6. writeAdOutcome (when action targets a specific ad)
 *   7. create notification (when surfaced=true)
 *
 * Failure model: each campaign's analysis runs inside a try/catch so
 * one bad campaign doesn't tank the cron. Errors are aggregated and
 * returned in the response for monitoring.
 */

import { NextResponse } from "next/server";
import { createAdminClient } from "@/services/database/admin";
import { runCampaignSnapshot } from "@/services/analysis/runCampaignSnapshot";
import { runAnalysisPasses } from "@/services/analysis/runAnalysisPasses";
import { runAnalystLlm } from "@/services/analysis/runAnalystLlm";
import { validateAnalystOutput } from "@/services/analysis/validateAnalystOutput";
import { writeAdOutcome } from "@/services/analysis/writeAdOutcome";

export async function GET(request) {
  const authHeader = request.headers.get("authorization");
  if (authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const adminClient = createAdminClient();
  const errors = [];
  let processed = 0;
  let surfaced = 0;
  let outcomeWrites = 0;

  // Find campaigns to analyze: status pushed (live), with a campaign_plan,
  // not paused or removed. Skip campaigns younger than 24h to give the
  // stabilization gate room.
  const { data: campaigns, error: campaignsErr } = await adminClient
    .from("campaigns")
    .select("id, user_id, status, meta_campaign_id, name, created_at")
    .eq("status", "pushed")
    .not("meta_campaign_id", "is", null);

  // Distinguish "no campaigns" from "query failed" so silent DB outages
  // don't masquerade as a clean run.
  if (campaignsErr) {
    console.error("[run-analyzer] campaigns query failed:", campaignsErr.message);
    return NextResponse.json(
      { error: "Failed to load campaigns", detail: campaignsErr.message },
      { status: 500 },
    );
  }

  for (const campaign of campaigns || []) {
    try {
      const result = await _withTimeout(
        analyzeOneCampaign(adminClient, campaign),
        ANALYZE_CAMPAIGN_TIMEOUT_MS,
        `campaign ${campaign.id}`,
      );
      processed += 1;
      if (result.surfaced) surfaced += 1;
      if (result.outcome_id) outcomeWrites += 1;
    } catch (err) {
      console.error(`[run-analyzer] campaign ${campaign.id}:`, err.message);
      errors.push({ campaign_id: campaign.id, error: err.message });
    }
  }

  return NextResponse.json({
    processed,
    surfaced,
    outcomeWrites,
    errors,
  });
}

// Per-campaign timeout. Sized for: snapshot (~5s) + 9 passes (~2s) + LLM
// analyst (~10s + retry headroom) + ad_outcomes write + notification.
// Below 30s feels tight given Anthropic 5xx retries; above 60s burns
// the Vercel 300s envelope when a tail-end of campaigns all stall.
const ANALYZE_CAMPAIGN_TIMEOUT_MS = 45_000;

async function _withTimeout(promise, ms, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () => reject(new Error(`Timed out after ${ms}ms (${label})`)),
      ms,
    );
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Analyze ONE campaign end-to-end. Returns { surfaced, outcome_id, ... }.
 * Exported for the future manual-trigger route + tests.
 */
export async function analyzeOneCampaign(adminClient, campaign) {
  // Locate plan
  const { data: plan } = await adminClient
    .from("campaign_plans")
    .select("id, plan_data, user_id")
    .eq("user_id", campaign.user_id)
    .or(`plan_data->>meta_campaign_id.eq.${campaign.meta_campaign_id},id.in.(select plan_id from campaigns where meta_campaign_id='${campaign.meta_campaign_id}')`)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Snapshot
  const snapshot = await runCampaignSnapshot({
    supabase: adminClient,
    planId: plan?.id || campaign.id,
    metaCampaignId: campaign.meta_campaign_id,
    userId: campaign.user_id,
    days: 7,
  });

  if (snapshot.skipped) {
    return { skipped: true, reason: snapshot.skip_reason, surfaced: false };
  }

  // Passes
  const passOutput = await runAnalysisPasses({ snapshot, plan, thresholds: null });

  // M1 guard: non-ecom objective → the ecom analyzer didn't fire. Skip the LLM
  // analyst + notification (both ecom-shaped); the campaign's live Meta metrics
  // are surfaced objective-agnostically by buildCampaignContext. No diagnoses,
  // no ecom recommendations on a lead-gen / traffic / app campaign.
  if (passOutput.objective_agnostic) {
    return { objective_agnostic: true, reason: passOutput.skip_reason, surfaced: false };
  }

  // LLM analyst
  const llmOutput = await runAnalystLlm({
    snapshot,
    passResults: passOutput.results,
    thresholds: null,
  });

  // Validate
  const validation = validateAnalystOutput(llmOutput, {
    snapshot,
    passResults: passOutput.results,
  });

  // ad_outcomes write — always for actions targeting a specific ad,
  // regardless of surface state (per Phase 7 plan, calibration depends
  // on capturing every verdict).
  let outcomeId = null;
  const action = validation.output?.recommended_action;
  if (action?.target_id && _isVerdictAction(action.type)) {
    const targetAd = (snapshot.ads || []).find((a) => a.ad_id === action.target_id);
    if (targetAd) {
      const verdict = _verdictFromAction(action.type);
      const result = await writeAdOutcome(adminClient, {
        userId: campaign.user_id,
        adId: action.target_id,
        campaignId: campaign.meta_campaign_id,
        planId: plan?.id,
        verdict,
        triggerFired: _triggerFromAction(action.type),
        metricsAtVerdict: {
          ctr: targetAd.ctr,
          hook_rate: targetAd.hook_rate,
          frequency: targetAd.frequency,
          cpa_cents: targetAd.cpa_cents,
          spend_cents: targetAd.spend_cents,
          conversions: targetAd.conversions,
          roas: targetAd.roas,
          days_running: targetAd.days_in_window,
        },
        bucketInput: {
          product: plan?.plan_data?.product || {},
          intent: plan?.plan_data?.intent || {},
        },
      });
      outcomeId = result?.id || null;
    }
  }

  // Notification — surface only when validation green-lighted. Track whether
  // the insert actually landed so the cron's `surfaced` count reflects
  // user-visible notifications, not just intent to surface.
  let notificationId = null;
  if (validation.surfaced) {
    notificationId = await _createAnalyzerNotification(adminClient, {
      userId: campaign.user_id,
      campaignId: campaign.meta_campaign_id,
      planId: plan?.id || null,
      output: validation.output,
      outcomeId,
    });
  }

  return {
    campaign_id: campaign.id,
    snapshot_skipped: false,
    passes: passOutput.summary,
    halted_at: passOutput.halt_pass,
    confidence: validation.confidence,
    surfaced: Boolean(notificationId),
    valid: validation.valid,
    reasons: validation.reasons,
    outcome_id: outcomeId,
  };
}

function _isVerdictAction(type) {
  return ["kill_ad", "scale_ad_set", "refresh_creative", "pause_audience"].includes(type);
}

function _verdictFromAction(type) {
  if (type === "kill_ad" || type === "refresh_creative") return "killed";
  if (type === "scale_ad_set") return "scaled";
  if (type === "pause_audience") return "killed";
  return "inconclusive";
}

function _triggerFromAction(type) {
  // For v1 we don't have the trigger that the analyst leaned on; the
  // analyst's reasoning has it. Write a coarse trigger; future
  // improvement: parse the reasoning or have the LLM emit it.
  if (type === "kill_ad") return "kill_recommendation";
  if (type === "scale_ad_set") return "scale_recommendation";
  if (type === "refresh_creative") return "refresh_recommendation";
  if (type === "pause_audience") return "pause_audience";
  return "unspecified";
}

async function _createAnalyzerNotification(admin, { userId, campaignId, planId, output, outcomeId }) {
  // Dedup: avoid creating an identical-title notification while a prior
  // unread one for the same campaign exists.
  const title = `Blot recommends: ${_actionLabel(output.recommended_action?.type)}`;
  const { data: existing } = await admin
    .from("notifications")
    .select("id")
    .eq("user_id", userId)
    .eq("campaign_id", campaignId)
    .eq("is_read", false)
    .eq("title", title)
    .limit(1);
  if ((existing || []).length > 0) {
    return null;
  }

  const { data: inserted, error } = await admin
    .from("notifications")
    .insert({
      user_id: userId,
      campaign_id: campaignId,
      title,
      body: `${output.diagnosis} ${output.reasoning || ""}`.trim(),
      type: "analyzer_recommendation",
      metadata: {
        plan_id: planId,
        outcome_id: outcomeId,
        recommended_action: output.recommended_action,
        confidence: output.confidence,
        cited_metrics: output.cited_metrics,
      },
    })
    .select("id")
    .single();
  if (error) {
    console.warn("[analyzer:notification] insert failed:", error.message);
    return null;
  }
  return inserted?.id || null;
}

function _actionLabel(type) {
  const map = {
    kill_ad: "kill ad",
    scale_ad_set: "scale ad set",
    refresh_creative: "refresh creative",
    pause_audience: "pause audience",
    consolidate_budget: "consolidate budget",
    review_setup: "review setup",
    wait: "wait",
    none: "no action",
  };
  return map[type] || "review";
}

// Exported for tests
export const __test__ = {
  _isVerdictAction,
  _verdictFromAction,
  _triggerFromAction,
  _actionLabel,
};
