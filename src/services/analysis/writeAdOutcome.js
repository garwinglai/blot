/**
 * Write a single ad_outcomes row at the moment an intervention fires.
 *
 * Called by the analyzer's Layer 4 (HITL surface): when a trigger
 * fires + user is notified + user takes action (or declines), we
 * capture the verdict + the metrics that were live + the thresholds
 * that were active. This is the source-of-truth granular record that
 * feeds:
 *   - threshold-cascade learnings tier
 *   - asset performance retrospective
 *   - calibration eval suite
 *   - assembleCampaignContext (recent verdicts injected into chat)
 *
 * Write from day 1, even though the learnings tier is dormant for
 * months — without day-1 capture we forfeit compounding data.
 *
 * See memory: [[ad-outcomes-layer]], [[continuous-monitoring-analyzer]].
 */

import { canonicalBucketWithKey } from "@/lib/ai/agents/strategist/bucketing";

/**
 * @param {object} adminClient - Supabase admin or user-scoped client
 *   (admin recommended; the writer runs from the cron/analyzer path).
 * @param {object} params
 * @param {string} params.userId
 * @param {string} params.adId - generated_ads.id
 * @param {string} [params.campaignId] - Meta campaign ID (string, not campaigns.id UUID)
 * @param {string} params.planId - campaign_plans.id
 * @param {string} params.verdict - 'scaled'|'killed'|'inconclusive'|'still_running'|'fading'
 * @param {string} params.triggerFired - which 9-pass trigger ('fatigue', 'spend_kill', etc.)
 * @param {object} params.metricsAtVerdict - snapshot at verdict time
 * @param {object} [params.thresholdAtVerdict] - inline snapshot of thresholds (for audit)
 * @param {string} [params.thresholdSetId] - FK to campaign_thresholds.id
 * @param {boolean} [params.userApproved] - HITL response (null = not yet)
 * @param {object} [params.userModified] - what the user changed if anything
 * @param {object} params.bucketInput - { product, intent } used to compute bucket_key
 * @returns {Promise<{ id: string, bucket_key: string } | null>}
 */
export async function writeAdOutcome(adminClient, {
  userId,
  adId,
  campaignId = null,
  planId,
  verdict,
  triggerFired,
  metricsAtVerdict,
  thresholdAtVerdict = null,
  thresholdSetId = null,
  userApproved = null,
  userModified = null,
  bucketInput,
}) {
  if (!userId || !adId || !planId || !verdict) {
    console.warn("[writeAdOutcome] Missing required fields", {
      hasUserId: !!userId, hasAdId: !!adId, hasPlanId: !!planId, verdict,
    });
    return null;
  }

  // Compute bucket_key deterministically. Same canonical context →
  // same bucket → learnings tier can aggregate.
  const { bucket_key } = canonicalBucketWithKey(bucketInput || {});

  const row = {
    user_id: userId,
    ad_id: adId,
    campaign_id: campaignId,
    plan_id: planId,
    bucket_key,
    verdict,
    verdict_at: new Date().toISOString(),
    trigger_fired: triggerFired,
    metrics_at_verdict: metricsAtVerdict || null,
    threshold_at_verdict: thresholdAtVerdict,
    threshold_set_id: thresholdSetId,
    user_approved: userApproved,
    user_modified: userModified,
  };

  try {
    const { data, error } = await adminClient
      .from("ad_outcomes")
      .insert(row)
      .select("id, bucket_key")
      .single();

    if (error) {
      console.warn("[writeAdOutcome] DB error:", error.message);
      return null;
    }
    return data;
  } catch (err) {
    console.warn("[writeAdOutcome] threw:", err.message);
    return null;
  }
}

/**
 * Update an existing ad_outcomes row with the observed outcome after
 * the user's intervention has had time to play out. Called by a
 * follow-up cron pass that compares post-intervention metrics to
 * pre-intervention.
 *
 * @param {object} adminClient
 * @param {object} params
 * @param {string} params.outcomeId - ad_outcomes.id
 * @param {object} params.outcomeObserved - { days_followed_up, follow_up_metrics, intervention_worked }
 * @returns {Promise<boolean>}
 */
export async function updateOutcomeObserved(adminClient, { outcomeId, outcomeObserved }) {
  if (!outcomeId || !outcomeObserved) return false;
  try {
    const { error } = await adminClient
      .from("ad_outcomes")
      .update({
        outcome_observed: outcomeObserved,
        updated_at: new Date().toISOString(),
      })
      .eq("id", outcomeId);
    if (error) {
      console.warn("[updateOutcomeObserved] DB error:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[updateOutcomeObserved] threw:", err.message);
    return false;
  }
}

/**
 * Update an existing ad_outcomes row with the user's response (the
 * HITL Layer 4 acknowledgment). Called when the user approves,
 * declines, or modifies a recommended intervention.
 *
 * @param {object} adminClient
 * @param {object} params
 * @param {string} params.outcomeId
 * @param {boolean} params.userApproved
 * @param {object} [params.userModified]
 * @returns {Promise<boolean>}
 */
export async function updateOutcomeUserResponse(adminClient, { outcomeId, userApproved, userModified = null }) {
  if (!outcomeId || typeof userApproved !== "boolean") return false;
  try {
    const { error } = await adminClient
      .from("ad_outcomes")
      .update({
        user_approved: userApproved,
        user_modified: userModified,
        updated_at: new Date().toISOString(),
      })
      .eq("id", outcomeId);
    if (error) {
      console.warn("[updateOutcomeUserResponse] DB error:", error.message);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[updateOutcomeUserResponse] threw:", err.message);
    return false;
  }
}
