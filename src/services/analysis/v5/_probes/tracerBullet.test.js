/**
 * v5 Phase F — tracer-bullet manual probe (NOT a unit test).
 *
 * Runs the v5 analyzer end-to-end against a real v5 plan in the live Supabase
 * dev DB and prints the resulting diagnosis_results + lifecycle_actions rows
 * for visual verification. Skipped by default; opt in with V5_TRACER=1.
 *
 * Usage:
 *   V5_TRACER=1 V5_PLAN_ID=<plan-uuid> npx vitest run scripts/v5-tracer-bullet.test.js
 *   # or
 *   V5_TRACER=1 V5_USER_ID=<user-uuid> npx vitest run scripts/v5-tracer-bullet.test.js
 *
 * Reads NEXT_PUBLIC_SUPABASE_URL + NEXT_PUBLIC_SUPABASE_ADMIN_KEY from .env.local.
 *
 * What it does:
 *   1. Loads the plan(s) — by V5_PLAN_ID, or all v5 plans for V5_USER_ID
 *   2. For each, calls runV5AnalyzerForPlan via evaluateCheckpoints' code path
 *   3. Reads back the resulting diagnosis_results + lifecycle_actions rows
 *   4. Prints a summary
 *
 * Side effects: yes — writes to diagnosis_results + lifecycle_actions if the
 * analyzer fires. The DRY_RUN env var disables persistence and runs the
 * pure analyzer only.
 */

import "dotenv/config";
import { config as loadEnvLocal } from "dotenv";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { createClient } from "@supabase/supabase-js";

// .env.local takes precedence over .env (Next.js convention)
loadEnvLocal({ path: path.resolve(process.cwd(), ".env.local"), override: true });

import { runV5Analyzer } from "@/services/analysis/v5/analyzer";
import { upsertV5Findings, upsertV5Recommendations } from "@/services/analysis/lifecycleUpsert";
import { isV5Plan } from "@/hooks/plan/planViewModel";

const ENABLED = process.env.V5_TRACER === "1";
const DRY_RUN = process.env.DRY_RUN === "1";
const PLAN_ID = process.env.V5_PLAN_ID || null;
const USER_ID = process.env.V5_USER_ID || null;

// Synthetic injection — overrides DB-derived observed/pixelHealth so we can
// exercise branch-firing paths without waiting for real underperformance.
//   INJECT=hook_failure  → impressions=2000, hook_rate=10 (well below band)
//                          + a pass-everything pixel snapshot
// Composable with DRY_RUN=1 to avoid writes.
const INJECT = process.env.INJECT || null;

function buildSyntheticForHookFailure() {
  return {
    observed: {
      window: { end_date: new Date().toISOString().slice(0, 10) },
      aggregates: { impressions: 2000, clicks: 30, conversions: 1 },
      rates: {
        hook_rate_pct: 10,            // critical: < 0.7 × low(25) = critical
        ctr_pct: 1.5,                 // within typical band
        lpv_per_click_pct: 85,
        atc_per_lpv_pct: 10,
        purchase_per_atc_pct: 30,
      },
      perAd: [
        { ad_id: "synthetic-ad-1", creative_type: "video", hook_rate_pct: 8 },
        { ad_id: "synthetic-ad-2", creative_type: "video", hook_rate_pct: 12 },
      ],
    },
    pixelHealth: {
      snapshot_date: new Date().toISOString().slice(0, 10),
      emq_scores: { PageView: 7, AddToCart: 7, Purchase: 7 },
      capi_coverage: {},
      last_fired_per_event: {},
    },
  };
}

(ENABLED ? describe : describe.skip)("v5 tracer-bullet probe", () => {
  it("runs runV5Analyzer against live Supabase rows", async () => {
    if (!process.env.NEXT_PUBLIC_SUPABASE_URL || !process.env.NEXT_PUBLIC_SUPABASE_ADMIN_KEY) {
      throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL / NEXT_PUBLIC_SUPABASE_ADMIN_KEY in .env.local");
    }
    if (!PLAN_ID && !USER_ID) {
      throw new Error("Set V5_PLAN_ID=<uuid> or V5_USER_ID=<uuid>");
    }

    const supa = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
      process.env.NEXT_PUBLIC_SUPABASE_ADMIN_KEY,
    );

    let q = supa.from("campaign_plans").select("id, user_id, campaign_id, plan_data, version, status");
    if (PLAN_ID) q = q.eq("id", PLAN_ID);
    else q = q.eq("user_id", USER_ID).eq("status", "pushed");
    const { data: plans, error: pe } = await q;
    if (pe) throw pe;
    if (!plans?.length) {
      console.log("No plans found for the given filter.");
      return;
    }

    console.log(`\n=== v5 tracer-bullet — ${plans.length} plan(s) ${DRY_RUN ? "(DRY_RUN)" : "(LIVE WRITE)"} ===\n`);

    let v5Count = 0;
    let v4Count = 0;
    let firedCount = 0;

    for (const plan of plans) {
      const isV5 = isV5Plan(plan.plan_data);
      const tag = `[plan ${plan.id} | campaign ${plan.campaign_id}]`;
      if (!isV5) {
        v4Count++;
        console.log(`${tag} skipped — v4 plan (would route through legacy path in cron)`);
        continue;
      }
      v5Count++;

      // ── Build observed + pixelHealth: synthetic injection wins over DB ──
      let observed;
      let pixelHealth;

      if (INJECT === "hook_failure") {
        const syn = buildSyntheticForHookFailure();
        observed = syn.observed;
        pixelHealth = syn.pixelHealth;
        console.log(`${tag} INJECTED hook_failure synthetic payload`);
      } else {
        const { data: m } = await supa
          .from("campaign_metrics_daily")
          .select("date, impressions, clicks, conversions, hook_rate_pct, ctr_pct, ctr, lpv_per_click_pct, atc_per_lpv_pct, purchase_per_atc_pct")
          .eq("user_id", plan.user_id).eq("campaign_id", plan.campaign_id).eq("entity_type", "campaign")
          .order("date", { ascending: false }).limit(1).maybeSingle();
        observed = {
          window: m?.date ? { end_date: m.date } : null,
          aggregates: {
            impressions: Number(m?.impressions || 0),
            clicks: Number(m?.clicks || 0),
            conversions: Number(m?.conversions || 0),
          },
          rates: {
            hook_rate_pct: m?.hook_rate_pct ?? null,
            ctr_pct: m?.ctr_pct ?? m?.ctr ?? null,
            lpv_per_click_pct: m?.lpv_per_click_pct ?? null,
            atc_per_lpv_pct: m?.atc_per_lpv_pct ?? null,
            purchase_per_atc_pct: m?.purchase_per_atc_pct ?? null,
          },
          perAd: [],
        };
        const pixelId = plan.plan_data?.source_inputs_snapshot?.pixel_id;
        pixelHealth = null;
        if (pixelId) {
          const { data: ph } = await supa
            .from("pixel_health_snapshots")
            .select("snapshot_date, emq_scores, capi_coverage, last_fired_per_event")
            .eq("user_id", plan.user_id).eq("pixel_id", pixelId)
            .order("snapshot_date", { ascending: false }).limit(1).maybeSingle();
          pixelHealth = ph || null;
        }
      }

      // INJECT always overrides bands so the synthetic test is meaningful even
      // when the real plan's bands have null/missing values for the stage we
      // want to exercise (e.g., hook stage with no past data → null band →
      // analyzer correctly flags unmeasured but we can't see the firing path).
      if (INJECT) {
        const SOURCE = { layer: "L3", layer_name: "blot_platform_exact", attribution_text: "Synthetic test bands", evidence_link: null };
        plan.plan_data = {
          ...plan.plan_data,
          hypothesis: {
            ...(plan.plan_data?.hypothesis || {}),
            expected_funnel_bands: [
              { stage: "impression", low_pct: null, high_pct: null, source: SOURCE, confidence: "high", requires: [] },
              { stage: "hook",       low_pct: 25,   high_pct: 35,   source: SOURCE, confidence: "high", requires: [] },
              { stage: "click",      low_pct: 1.0,  high_pct: 2.0,  source: SOURCE, confidence: "high", requires: [] },
              { stage: "lpv",        low_pct: 80,   high_pct: 92,   source: SOURCE, confidence: "high", requires: ["pixel_installed"] },
              { stage: "atc",        low_pct: 8,    high_pct: 14,   source: SOURCE, confidence: "moderate", requires: ["pixel_installed"] },
              { stage: "purchase",   low_pct: 25,   high_pct: 40,   source: SOURCE, confidence: "moderate", requires: ["pixel_installed"] },
            ],
          },
          test_structure: { ...(plan.plan_data?.test_structure || {}), creative_mix: "video_only" },
          _shopifyConnected: true,
        };
        console.log(`${tag} INJECTED synthetic bands (plan had none)`);
      }

      const { data: recentActions } = await supa
        .from("lifecycle_actions")
        .select("id, action_type, signal_data, suppression_until")
        .eq("user_id", plan.user_id).eq("campaign_id", plan.campaign_id)
        .gt("suppression_until", new Date().toISOString());

      const result = runV5Analyzer({
        plan, observed, pixelHealth, recentActions: recentActions || [],
      });

      if (result.skipped) {
        console.log(`${tag} analyzer skipped (${result.reason})`);
        continue;
      }

      const findingCount = result.findings.length;
      const stagesUnmeasured = result.observability.stages_unmeasured;
      const overall = result.health_state.overall;
      console.log(`${tag} v5 analyzer ran:`);
      console.log(`   overall=${overall}  findings=${findingCount}  unmeasured_stages=[${stagesUnmeasured.join(",")}]`);
      console.log(`   observed: imp=${observed.aggregates.impressions} hook=${observed.rates.hook_rate_pct ?? "—"} ctr=${observed.rates.ctr_pct ?? "—"}`);

      // Debug: per-stage state when synthetic injection is on
      if (INJECT) {
        console.log(`   stages_seen=${result.campaign_funnel_states.map((s) => `${s.stage}:${s.severity}(obs=${s.observed_pct},band=[${s.expected_band?.low_pct ?? "—"},${s.expected_band?.high_pct ?? "—"}])`).join(" | ")}`);
        console.log(`   plan_bands=${(plan.plan_data?.hypothesis?.expected_funnel_bands || []).map((b) => `${b.stage}[${b.low_pct},${b.high_pct}]`).join(" | ") || "(none)"}`);
        console.log(`   _shopifyConnected=${plan.plan_data?._shopifyConnected}`);
      }

      for (const f of result.findings) {
        firedCount++;
        console.log(`   FIRED: branch=${f.branch_id} severity=${f.severity} stable_id=${f.stable_id}`);
        console.log(`          observed_pct=${f.finding?.observed_pct} band=[${f.finding?.expected_band?.low_pct}, ${f.finding?.expected_band?.high_pct}]`);
        console.log(`          recommendations=${f.recommendations.map((r) => r.action_type).join(", ")}`);
      }

      if (!DRY_RUN && result.findings.length) {
        if (!plan.campaign_id) {
          console.log(`   PERSISTENCE SKIPPED — plan has no campaign_id (likely pre-launch). Run with DRY_RUN=1 to suppress this notice.`);
          continue;
        }
        const findingRows = await upsertV5Findings(supa, { userId: plan.user_id, campaignId: plan.campaign_id, findings: result.findings });
        const recRows = await upsertV5Recommendations(supa, { userId: plan.user_id, campaignId: plan.campaign_id, findings: result.findings });
        console.log(`   PERSISTED: ${findingRows.length} diagnosis_results row(s), ${recRows.length} lifecycle_actions row(s)`);

        // Read back to confirm persisted shape
        for (const fr of findingRows) {
          const { data } = await supa.from("diagnosis_results").select("rule_key, severity, status, signal_data").eq("id", fr.id).single();
          console.log(`   READBACK diagnosis_results ${fr.id}:`);
          console.log(`     rule_key=${data?.rule_key}`);
          console.log(`     severity=${data?.severity}  status=${data?.status}`);
          console.log(`     signal_data.branch_id=${data?.signal_data?.branch_id}`);
          console.log(`     signal_data.rule_confidence_at_fire=${data?.signal_data?.rule_confidence_at_fire}`);
          console.log(`     signal_data.regression_of=${data?.signal_data?.regression_of}`);
        }
        for (const r of recRows) {
          const { data } = await supa.from("lifecycle_actions").select("action_type, severity, status, re_evaluation_schedule, suppression_until, meta_learning_impact, signal_data").eq("id", r.id).single();
          console.log(`   READBACK lifecycle_actions ${r.id}:`);
          console.log(`     action_type=${data?.action_type}  severity=${data?.severity}  status=${data?.status}`);
          console.log(`     re_evaluation_schedule=${JSON.stringify(data?.re_evaluation_schedule)}`);
          console.log(`     suppression_until=${data?.suppression_until}`);
          console.log(`     meta_learning_impact=${data?.meta_learning_impact}`);
          console.log(`     signal_data.suppress_findings_on=${JSON.stringify(data?.signal_data?.suppress_findings_on)}`);
        }
      }
    }

    console.log(`\n=== summary === v5_plans=${v5Count}  v4_plans=${v4Count}  findings_fired=${firedCount}\n`);
    expect(v5Count + v4Count).toBeGreaterThan(0);
  }, 60_000);
});
