/**
 * GET /api/conversations/:id/calibrated-metrics?objective=OUTCOME_SALES
 *
 * Returns the user's auto-pulled past-Meta-campaign calibration data for this
 * conversation. The intake budget simulator calls this *before* submission so
 * its CPA recommendation matches what plan-gen will compute server-side. Same
 * cache slot (`conversations.metadata.calibrated_metrics_cache`) the bulk
 * intake controller already reads/writes — so warming it here means the
 * controller hits the cache on submit too.
 *
 * Response:
 *   {
 *     calibrated_metrics: { meta_cpm_cents, meta_ctr_pct, meta_cvr_pct, ... } | null,
 *     campaign_count: number,
 *     matched_count: number,
 *     source: "cache_hit" | "fresh_pull" | "no_meta" | "no_campaigns" | "fetch_failed",
 *     fetched_at: ISO string | null,
 *   }
 *
 * Never throws — Meta API failures fall through to `source: "fetch_failed"`
 * with `calibrated_metrics: null` so the caller falls back to industry.
 */

import { NextResponse } from "next/server";
import { getAuthUser } from "@/lib/utils/withAuth";
import { getCampaigns } from "@/services/meta";
import {
  rollupMetricsFromCampaigns,
  buildCalibratedMetricsPayload,
} from "@/lib/ads/business/rollupMetricsFromCampaigns";

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

// Bump this any time the rollup math changes shape so prior cache entries
// are treated as misses and re-pulled. Reset to 1 once stable. Currently:
//   v2 — fixed CPM/CTR aggregation (was spend-weighted mean of per-campaign
//        rates, now correct Σspend / Σimpressions × 1000).
//   v3 — switched CTR + CVR derivation to link clicks (inline_link_clicks)
//        instead of all clicks. Industry benchmarks now scale to link basis
//        in lookupIndustryBenchmarks. Past CPM also gets a 0.8 portability
//        factor reflecting partial creative coupling.
//   v4 — extended link-CTR scaling to the L5 cascade path (lookupBenchmark)
//        which previously bypassed it; the simulator's industry-side CTR
//        was rendering as raw all-CTR (e.g. 2.19%) instead of link CTR
//        (1.10%), inflating the industry component of the blend.
//   v5 — added total_impressions + total_link_clicks to the payload for
//        sample-size-aware deviation dampening. Past CPM also now uses
//        asymmetric dampening (past_higher trusted more, conservative for
//        the budget recommendation). High-volume past data no longer gets
//        pulled toward industry as aggressively.
//   v6 — cross-objective CPM correction (1/0.7) applied when contributing
//        campaigns are non-matching objectives. Lead-Gen CPM understates
//        Sales auction cost; raise the projection to compensate. Ships with
//        confidence + range UI in the simulator.
//   v7 — cross_objective payload now also stores raw aggregates
//        (cpm_cents_raw / ctr_pct_raw) so the UI can show the user's literal
//        account numbers in "Your past" instead of the projection-corrected
//        version. The corrected fields stay around for the blend math.
const CACHE_SCHEMA_VERSION = 7;

export async function GET(request, { params }) {
  try {
    const { id: conversationId } = await params;
    const { user, error: authError, supabase } = await getAuthUser();
    if (authError || !user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const objective = new URL(request.url).searchParams.get("objective") || "OUTCOME_SALES";

    const { data: conversation } = await supabase
      .from("conversations")
      .select("id, metadata")
      .eq("id", conversationId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found" }, { status: 404 });
    }

    const existingMeta = conversation.metadata || {};
    const cached = existingMeta.calibrated_metrics_cache;

    // Cache hit — same TTL + same objective gating bulkIntakeController uses.
    // Schema version must match too: any rollup math change bumps the version
    // so stale entries with the old math don't persist for 24h after deploy.
    if (
      cached?.fetched_at &&
      cached.objective === objective &&
      cached.schema_version === CACHE_SCHEMA_VERSION
    ) {
      const ageMs = Date.now() - new Date(cached.fetched_at).getTime();
      if (ageMs < CACHE_TTL_MS) {
        return NextResponse.json({
          calibrated_metrics: cached.calibrated_metrics || null,
          campaign_count: cached.campaign_count || 0,
          matched_count: cached.matched_count || 0,
          source: "cache_hit",
          fetched_at: cached.fetched_at,
        });
      }
    }

    // Cold cache — pull fresh from Meta. No integration → industry-only fallback.
    const { data: integration } = await supabase
      .from("user_integrations")
      .select("access_token, ad_account_id")
      .eq("user_id", user.id)
      .eq("platform", "meta")
      .eq("is_active", true)
      .not("ad_account_id", "is", null)
      .limit(1)
      .maybeSingle();

    if (!integration?.access_token || !integration?.ad_account_id) {
      return NextResponse.json({
        calibrated_metrics: null,
        campaign_count: 0,
        matched_count: 0,
        source: "no_meta",
        fetched_at: null,
      });
    }

    let pastCampaigns = [];
    let calibratedMetrics = null;
    let matchedCount = 0;
    try {
      const all = await getCampaigns(integration.access_token, integration.ad_account_id, {
        datePreset: "maximum",
      });
      pastCampaigns = (all || []).filter((c) => (c?.insights?.spend || 0) > 0);

      if (pastCampaigns.length > 0) {
        const rollup = rollupMetricsFromCampaigns({
          campaigns: pastCampaigns,
          currentObjective: objective,
        });
        calibratedMetrics = buildCalibratedMetricsPayload(rollup, "past_campaigns");
        matchedCount = rollup.matchedObjectiveCount || 0;
        // CVR is product/landing-page-specific — not a reliable account signal.
        // Mirrors the strip in bulkIntakeController.
        if (calibratedMetrics) {
          calibratedMetrics = { ...calibratedMetrics, meta_cvr_pct: null };
        }
      }
    } catch (err) {
      console.warn("[calibrated-metrics] Meta fetch failed:", err.message);
      return NextResponse.json({
        calibrated_metrics: null,
        campaign_count: 0,
        matched_count: 0,
        source: "fetch_failed",
        fetched_at: null,
      });
    }

    const fetchedAt = new Date().toISOString();
    const cachePayload = {
      objective,
      calibrated_metrics: calibratedMetrics,
      campaign_count: pastCampaigns.length,
      matched_count: matchedCount,
      campaigns: pastCampaigns,
      fetched_at: fetchedAt,
      schema_version: CACHE_SCHEMA_VERSION,
    };

    // Best-effort cache write. Failure here doesn't block the response — the
    // controller will re-pull on submit if the cache didn't land.
    supabase
      .from("conversations")
      .update({
        metadata: { ...existingMeta, calibrated_metrics_cache: cachePayload },
      })
      .eq("id", conversationId)
      .eq("user_id", user.id)
      .then(({ error }) => {
        if (error) console.warn("[calibrated-metrics] cache persist failed:", error.message);
      });

    return NextResponse.json({
      calibrated_metrics: calibratedMetrics,
      campaign_count: pastCampaigns.length,
      matched_count: matchedCount,
      source: pastCampaigns.length === 0 ? "no_campaigns" : "fresh_pull",
      fetched_at: fetchedAt,
    });
  } catch (err) {
    console.error("[calibrated-metrics] error:", err);
    return NextResponse.json({ error: err?.message || "Failed" }, { status: 500 });
  }
}
