/**
 * dogfoodLoop.test.js — the strategist-loop DOGFOOD harness (P7 + P8 + P3).
 *
 * Gated: runs ONLY with DOGFOOD_DB=1 (a no-op in the normal suite). It connects to
 * the real dogfood DB with the service-role key from .env.local and exercises the
 * ACTUAL shipped functions (not fixtures) against the account's real plan_data +
 * synced metrics — catching integration issues unit tests can't. It is READ-ONLY:
 * the P8 section is a DRY RUN (evaluates triggers, never inserts a notification).
 *
 * Run:  DOGFOOD_DB=1 npx vitest run src/services/analysis/monitor/__tests__/dogfoodLoop.test.js
 * Re-run it after each dogfood step (build a plan → analyze it → sync fresh metrics)
 * to validate the loop end to end.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createClient } from "@supabase/supabase-js";

import { readLivingState } from "@/lib/ads/plan/livingState";
import { deriveWatchConditions, evaluateWatchTriggers, partitionConditions, daysUntilEnd } from "@/lib/ads/plan/watchConditions";
import { buildMonitorSnapshot, readPlanWatchInput, resolveMetaCampaignId } from "@/services/analysis/monitor/buildMonitorSnapshot";
import { checkSyncHealth } from "@/services/analysis/monitor/syncHealthCheck";
import { readCreativeOffer } from "@/lib/ai/agents/blot/creativePhase/buildCreativePhaseContext";
import { assessAngleFidelity, summarizeFidelityGaps } from "@/lib/ai/agents/blot/creativePhase/generation/angleFidelity";

const RUN = process.env.DOGFOOD_DB === "1";
const DOGFOOD_USER = process.env.DOGFOOD_USER || "9f1e3e8e-807c-4bec-8678-4d1339812bd1"; // garwing@blot.dev
const L = (...a) => console.log("[dogfood]", ...a);
const money = (c) => (c == null ? "—" : `$${(c / 100).toFixed(2)}`);

function loadEnv() {
  const envPath = resolve(process.cwd(), ".env.local");
  return Object.fromEntries(
    readFileSync(envPath, "utf8")
      .split("\n")
      .filter((l) => l && !l.startsWith("#") && l.includes("="))
      .map((l) => {
        const i = l.indexOf("=");
        return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")];
      }),
  );
}

describe.runIf(RUN)("DOGFOOD — strategist loop (live account, read-only)", () => {
  let supabase;
  let plans = [];
  let campaignsById = {};

  beforeAll(async () => {
    const env = loadEnv();
    supabase = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY);
    const { data } = await supabase
      .from("campaign_plans")
      .select("id, status, campaign_id, campaign_entity_id, plan_data, version, created_at")
      .eq("user_id", DOGFOOD_USER)
      .order("created_at", { ascending: false });
    plans = data || [];
    const entityIds = [...new Set(plans.map((p) => p.campaign_entity_id).filter(Boolean))];
    if (entityIds.length) {
      const { data: camps } = await supabase.from("campaigns").select("id, name, status, went_live_at, meta_campaign_id").in("id", entityIds);
      campaignsById = Object.fromEntries((camps || []).map((c) => [c.id, c]));
    }
  });

  it("reports the account state + data-readiness", async () => {
    const pushed = plans.filter((p) => p.status === "pushed");
    const withLiving = plans.filter((p) => readLivingState(p.plan_data));
    const withOffer = plans.filter((p) => p.plan_data?.offer && typeof p.plan_data.offer === "object");
    const { data: latest } = await supabase
      .from("campaign_metrics_daily").select("date").eq("user_id", DOGFOOD_USER)
      .order("date", { ascending: false }).limit(1).maybeSingle();
    const latestDate = latest?.date || null;
    const ageDays = latestDate ? Math.floor((Date.now() - new Date(`${latestDate}T00:00:00Z`).getTime()) / 86400000) : null;

    L("═══ ACCOUNT STATE ═══");
    L(`plans: ${plans.length} total, ${pushed.length} pushed`);
    L(`P7 living_state present on: ${withLiving.length} plan(s)`);
    L(`P3 offer present on: ${withOffer.length} plan(s)`);
    L(`freshest synced metrics: ${latestDate || "none"} (${ageDays == null ? "—" : `${ageDays} days old`})`);
    if (ageDays != null && ageDays > 8) L("⚠  metrics are STALE (>8d) — the P8 monitor would stale-skip; reconnect Meta / run sync-metrics for a live P8 test.");
    if (withLiving.length === 0) L("ℹ  no plan carries living_state yet — build a NEW plan (post-P7) to validate the seed + write-back.");
    expect(Array.isArray(plans)).toBe(true);
  });

  it("P7 — validates living_state shape + evolution where present", () => {
    const withLiving = plans.filter((p) => readLivingState(p.plan_data));
    L("═══ P7 LIVING STATE ═══");
    if (withLiving.length === 0) { L("none yet — skipping (build a fresh plan first)."); return; }
    for (const p of withLiving) {
      const ls = readLivingState(p.plan_data);
      L(`plan ${p.id.slice(0, 8)} (${p.plan_data?.objective}): thesis=${ls.thesis_status} phase=${ls.phase} analyses=${ls.analysis_count}`);
      L(`  decided: ${ls.decided.map((d) => d.decision).join(" | ") || "(none)"}`);
      L(`  watching_for: ${ls.watching_for.map((w) => w.watch).join(" | ") || "(none)"}`);
      L(`  ${ls.analysis_count > 0 ? "✓ evolved by an analysis (P7 slice 1)" : "• seed only, not yet analyzed (P7 slice 2)"}`);
      // Shape invariants.
      expect(["too_early", "holding", "at_risk", "broken", "proven", null]).toContain(ls.thesis_status);
      expect(ls.watching_for.length).toBeGreaterThan(0);
    }
  });

  it("P7 — dry-runs the seed derivation against real plan_data (would a rebuild ground correctly?)", () => {
    const pushed = plans.filter((p) => p.status === "pushed");
    L("═══ P7 SEED DERIVATION (dry run) ═══");
    for (const p of pushed) {
      const input = readPlanWatchInput(p.plan_data);
      const conditions = deriveWatchConditions(input);
      const monitorable = conditions.filter((c) => c.trigger).length;
      const flag = !input.objective ? "⚠ NO OBJECTIVE" : monitorable === 0 ? "⚠ no monitorable trigger" : "✓";
      L(`plan ${p.id.slice(0, 8)}: obj=${input.objective || "?"} be=${money(input.breakEvenCpaCents)} → ${conditions.length} watch-fors, ${monitorable} monitorable ${flag}`);
    }
    expect(true).toBe(true);
  });

  it("SYNC HEALTH — is fresh Meta data still flowing account-wide?", async () => {
    L("═══ SYNC HEALTH (systemic backstop) ═══");
    const health = await checkSyncHealth(supabase, { staleDays: 2 });
    L(`sync-metrics last ran: ${health.lastRunDate || "never"} (${health.runAgeDays == null ? "—" : `${health.runAgeDays}d ago`})`);
    L(`freshest ad data (info): ${health.freshestDate || "none"} (${health.dataAgeDays == null ? "—" : `${health.dataAgeDays}d old`})`);
    L(health.stale ? "  ⚠ STALE — the monitor would page ops (sync job stopped)" : "  ✓ pipeline healthy (no page)");
    expect(typeof health.stale).toBe("boolean");
  });

  it("P8 — dry-runs the monitor against live plans (no notifications sent)", async () => {
    const live = plans.filter((p) => p.status === "pushed");
    const now = new Date();
    L("═══ P8 MONITOR (DRY RUN — read-only) ═══");
    if (live.length === 0) { L("no pushed plans — skipping."); return; }
    for (const p of live) {
      const campaign = campaignsById[p.campaign_entity_id] || null;
      if (campaign && campaign.status && campaign.status !== "live") continue; // only live campaigns
      const metaCampaignId = resolveMetaCampaignId(p, campaign);
      if (!metaCampaignId) continue; // never launched
      const input = readPlanWatchInput(p.plan_data);
      if (!input.objective) { L(`plan ${p.id.slice(0, 8)}: no objective — skip`); continue; }
      const conditions = deriveWatchConditions(input);
      if (!conditions.some((c) => c.trigger)) { L(`plan ${p.id.slice(0, 8)}: nothing monitorable — skip`); continue; }

      // Mirror the live cron: PLAN-basis (deadline) evaluated from the calendar,
      // METRIC-basis against the snapshot when present + fresh.
      const { plan: planConds, metric: metricConds } = partitionConditions(conditions);
      const planTrips = evaluateWatchTriggers(planConds, { days_until_end: daysUntilEnd(input.endDate, now) });

      const snapshot = await buildMonitorSnapshot(supabase, {
        userId: DOGFOOD_USER,
        campaignId: metaCampaignId,
        objective: input.objective,
        learningStatus: p.plan_data?._learningStatus || null,
        wentLiveAt: campaign?.went_live_at || null,
        now,
      });
      L(`plan ${p.id.slice(0, 8)} (${campaign?.name || metaCampaignId}) obj=${input.objective}`);
      let metricTrips = [];
      if (!snapshot) {
        L("  no synced metrics — metric watches skipped (deadline still evaluated)");
      } else {
        L(`  snapshot: state=${snapshot.campaign_state} dataAge=${snapshot.data_age_days}d spend7d=${money(snapshot.spend_cents_7d)} cpr7d=${money(snapshot.result_cost_cents_7d)} cprRecent=${money(snapshot.result_cost_cents_recent)} cprBase=${money(snapshot.result_cost_cents_baseline)} daysRun=${snapshot.days_running} sinceDelivery=${snapshot.days_since_delivery}`);
        if (snapshot.data_age_days > 8) L("  → metrics STALE (>8d): metric watches skipped (deadline still evaluated) ✓");
        else metricTrips = evaluateWatchTriggers(metricConds, snapshot);
      }
      const trips = [...planTrips, ...metricTrips];
      if (trips.length === 0) L("  → nothing tripped (healthy / too early)");
      else trips.forEach((t) => L(`  → TRIP [${t.key}]: ${t.message} ${t.decision}`));
    }
    expect(true).toBe(true);
  });

  it("CREATIVE FIDELITY — do the locked angles on real plans carry what generation needs?", async () => {
    // The angle is discussed + locked, and buildAdPrompt reads every field — but
    // each is optional and silently falls back when absent (invented hook,
    // framework swap). This reads the REAL locked angles off creative_cohort_drafts
    // and reports where a chat agreement wouldn't reach the ad. Read-only.
    L("═══ CREATIVE ANGLE FIDELITY ═══");
    const planIds = plans.map((p) => p.id);
    if (!planIds.length) { L("no plans — skipping."); return; }
    const { data: drafts } = await supabase
      .from("creative_cohort_drafts")
      .select("plan_id, creatives")
      .in("plan_id", planIds);
    const withAngles = (drafts || []).filter((d) => Array.isArray(d.creatives) && d.creatives.some((c) => c?.angle));
    if (!withAngles.length) { L("no locked angles yet — build a campaign through lock_creative_angles first."); return; }
    for (const d of withAngles) {
      const angles = [];
      const seen = new Set();
      for (const c of d.creatives) {
        const label = c?.angle?.label;
        if (c?.angle && label && !seen.has(label)) { seen.add(label); angles.push(c.angle); }
      }
      L(`plan ${d.plan_id.slice(0, 8)}: ${angles.length} locked angle(s)`);
      for (const a of angles) {
        const f = assessAngleFidelity(a);
        if (f.faithful) L(`  ✓ "${a.label}" — faithful (hook + strategy + framework + buyer_reason all locked)`);
        else L(`  ⚠ "${a.label}" — gaps: ${summarizeFidelityGaps(f)} → ${f.gaps.map((g) => g.effect).join("; ")}`);
      }
    }
    expect(true).toBe(true);
  });

  it("P3 — reports offers where present", () => {
    const withOffer = plans.filter((p) => p.plan_data?.offer && typeof p.plan_data.offer === "object");
    L("═══ P3 OFFER ═══");
    if (withOffer.length === 0) { L("none yet — build a plan with an offer to validate the economics recompute."); return; }
    for (const p of withOffer) {
      const o = p.plan_data.offer;
      L(`plan ${p.id.slice(0, 8)}: ${o.type} — "${o.description}"`);
      if (o.economics?.applied) L(`  margin ${o.economics.base_margin_pct}% → ${o.economics.margin_pct}% (deal cost reflected in break-even) ✓`);
      // The last mile: does the offer actually REACH creative generation? It
      // was landing on the brief + economics but never the ad copy. readCreativeOffer
      // is the exact curation buildCreativePhaseContext feeds the copy prompt.
      const creativeOffer = readCreativeOffer(o);
      if (creativeOffer?.description) {
        L(`  → creative brief carries it: "${creativeOffer.description}" (buildAdPrompt injects this + GET_OFFER) ✓`);
      } else {
        L("  ⚠ offer would NOT reach the ad copy — no buyer-facing description on plan_data.offer");
      }
    }
    expect(true).toBe(true);
  });
});
