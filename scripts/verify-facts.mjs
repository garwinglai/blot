#!/usr/bin/env node
/**
 * verify-facts.mjs — run the REAL fact pipeline against a REAL campaign, and print only the
 * fields this session changed.
 *
 * ⚠️ WHY A DRY RUN AND NOT AN ANALYSIS. Every change made 2026-09-21 lives in the FACTS layer
 * (gatherFacts, fetchFreshData, funnelVsPlan, planSummary) — the prose layer only got prompt
 * text. `gatherFacts` is pure, so the whole mechanical half can be exercised with real Meta data
 * and NO Anthropic call and NO write to the owner's account. A full Analyze would cost ~$2 and
 * persist a row to prod to verify strings this cannot check anyway.
 *
 * ⚠️ AND FIXTURES ARE NOT ENOUGH. This session produced two bugs that every fixture passed and
 * only real data caught: a false `ad_count 2→4` drift, and geo/audience drift that could never
 * fire because it read guessed keys. Hence this.
 *
 * Read-only: Meta insight GETs + Supabase SELECTs. Writes nothing, anywhere.
 *
 * Usage: npm run verify:facts [-- --campaign <metaCampaignId>]
 */

import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { fetchFreshCampaignData } from "@/services/analysis/fetchFreshData";
import { gatherFacts } from "@/services/analysis/onDemand/gatherFacts";
import { buildPlanSummary } from "@/services/analysis/onDemand/planSummary";
import { buildFunnelVsPlan } from "@/services/analysis/onDemand/funnelVsPlan";

loadEnv({ path: ".env.local" });

const args = process.argv.slice(2);
const argOf = (name) => { const i = args.indexOf(`--${name}`); return i >= 0 ? args[i + 1] : null; };

// ⚠️ Same fallback order as audit-reads.mjs — the secret key was renamed, both names live.
const db = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
);
const money = (c) => (c == null ? "—" : `$${(c / 100).toFixed(2)}`);
const yn = (v) => (v == null ? "— (not reported)" : v === true ? "YES" : v === false ? "no" : String(v));

async function main() {
  // A connected Meta account with a token. Ordered so the pick is stable across runs.
  // ⚠️ The column is `platform`, not `provider`, and `is_active` matters — a disconnected row
  // keeps its token. Ordered so the pick is stable across runs (defaultAdAccount.js's rule).
  const { data: rows } = await db
    .from("user_integrations")
    .select("user_id, access_token, ad_account_id, metadata, connected_at")
    .eq("platform", "meta")
    .eq("is_active", true)
    .order("connected_at", { ascending: true });
  const connected = (rows || []).filter((r) => r.access_token && r.ad_account_id);
  if (!connected.length) return console.error("No connected Meta ad account with a token.");

  // The campaign with the most spend, because the volume gates are the point of most of this.
  let campaignId = argOf("campaign");
  if (!campaignId) {
    const { data: spend } = await db
      .from("campaign_metrics_daily")
      .select("campaign_id, spend_cents, user_id")
      .not("campaign_id", "is", null);
    const totals = {};
    for (const r of spend || []) {
      const t = (totals[r.campaign_id] ||= { cents: 0, user: r.user_id });
      t.cents += r.spend_cents || 0;
    }
    campaignId = Object.entries(totals).sort((a, b) => b[1].cents - a[1].cents)[0]?.[0];
  }
  if (!campaignId) return console.error("No campaign with spend found.");

  const ownerId = await ownerOf(campaignId);
  const owner = connected.find((r) => r.user_id === ownerId) || connected[0];
  console.log(`\ncampaign ${campaignId}  ·  ad account ${owner.ad_account_id}\n${"=".repeat(78)}`);

  const fresh = await fetchFreshCampaignData(owner.access_token, campaignId);
  if (!fresh || fresh.error) return console.error("Meta fetch failed:", fresh?.error || "no data");

  // The plan, if this campaign is one Blot built.
  /**
   * ⚠️ `meta_campaign_id` IS A FIELD INSIDE plan_data, NOT A COLUMN. Querying it as a column
   * returns an ERROR, and `maybeSingle()` without an error check turns that into a null plan — so
   * this harness reported "imported campaign, no Blot plan" about a campaign that has one. Exactly
   * the silent-null class this whole verification exists to catch, in the verifier itself.
   */
  const { data: plan, error: planErr } = await db
    .from("campaign_plans")
    .select("plan_data")
    .eq("plan_data->>meta_campaign_id", campaignId)
    .maybeSingle();
  if (planErr) console.error(`  ⚠️ plan lookup failed: ${planErr.message}`);
  const pd = plan?.plan_data || null;
  const planSummary = pd ? buildPlanSummary(pd) : null;

  /**
   * ⚠️ `industry_benchmark` IS WHAT MAKES `facts.benchmarks` EXIST. buildBenchmarkComparison
   * returns null without it, which makes funnelVsPlan's industry fallback look broken when it is
   * only unsupplied — the harness's fault, not the code's. Production fills this from
   * resolveBusinessContext; here a REAL sourced range stands in so the fallback path is exercised
   * with this campaign's actual delivery. cpm in CENTS, ctr in PERCENT — the shape the real one uses.
   */
  const businessContext = {
    industry_benchmark: {
      ai_generated: true,
      ranges: {
        cpm_cents: { low: 1200, high: 2800, confidence: "moderate" },
        ctr_pct: { low: 0.8, high: 2.0, confidence: "moderate" },
        cvr_pct: { low: 1.0, high: 4.0, confidence: "moderate" },
      },
      all_sources: [{ name: "stand-in for the harness", url: "" }],
    },
  };
  const facts = gatherFacts(fresh, businessContext);
  facts.funnel_vs_plan = buildFunnelVsPlan(facts, planSummary, pd?.hypothesis?.expected_bands);

  // ── 1. clicks: three counts, and which one the band is graded against ──
  const w = facts.snapshots?.window || {};
  const clickStage = (facts.funnel?.stages || []).find((s) => s.key === "clicks");
  console.log("\n【1】CLICK COUNTS  (commit 23df8f72 / 5b515bb5)");
  console.log(`  impressions            ${facts.campaign?.impressions ?? "—"}`);
  console.log(`  funnel clicks stage    ${clickStage?.count ?? "—"}   (link clicks, actions basis)`);
  console.log(`  snapshot.clicks        ${w.clicks ?? "—"}`);
  console.log(`  snapshot.outbound      ${w.outbound_clicks ?? "— (NOT REPORTED)"}`);
  console.log(`  snapshot.outbound_ctr  ${w.outbound_ctr_pct ?? "—"}%`);

  // ⚠️ Why funnel_vs_plan resolved (or did not). Its whole point is working on an IMPORTED
  // campaign via the industry-band fallback, so a null here on a campaign with real volume is a bug.
  console.log("\n【2a】BAND INPUTS");
  console.log(`  plan expected_bands    ${pd?.hypothesis?.expected_bands?.length ?? "none"}`);
  console.log(`  facts.benchmarks keys  ${Object.keys(facts.benchmarks || {}).join(", ") || "none"}`);
  const bm = facts.benchmarks?.metrics;
  console.log(`  benchmarks.metrics     ${Array.isArray(bm) ? bm.map((m) => `${m.key}[${m.low}-${m.high}]`).join(" ") : JSON.stringify(bm) || "none"}`);
  console.log(`  goal from plan         ${money(planSummary?.commitment?.goal_cost_per_result_cents)}`);

  const pc = facts.funnel_vs_plan?.cost_per_click;
  console.log("\n【2】WHICH CLICK THE BAND IS GRADED AGAINST");
  if (!pc) console.log("  funnel_vs_plan is null (no bands and no goal)");
  else {
    console.log(`  measured_as            ${pc.measured_as}`);
    console.log(`  band_applies           ${yn(pc.band_applies)}`);
    console.log(`  destination            ${pc.destination || "—"}  (confirmed: ${yn(pc.destination_confirmed)})`);
    console.log(`  link / outbound        ${pc.link_clicks ?? "—"} / ${pc.outbound_clicks ?? "—"}`);
    console.log(`  did NOT arrive         ${pc.clicked_but_did_not_arrive_pct ?? "—"}%`);
    console.log(`  cost per click         ${money(pc.actual_cents)} vs planned ${money(pc.planned_cents)}  (ratio ${pc.ratio ?? "—"})`);
    console.log(`  click rate             ${pc.click_rate?.actual_pct ?? "—"}%  → ${pc.click_rate?.position ?? "—"}`);
    console.log(`  cpm                    ${money(pc.cpm?.actual_cents)}  → ${pc.cpm?.position ?? "—"}`);
    if (pc.nobody_reached_the_destination) console.log(`  ⚠️ NOBODY ARRIVED     ${pc.nobody_reached_the_destination.why_it_matters}`);
    if (!pc.readable) console.log(`  not readable           ${pc.not_readable_reason}`);
  }

  // ── 3. attribution, read off the spec Blot itself set ──
  console.log("\n【3】ATTRIBUTION  (commit 0f8e617a / 56628088)");
  const o = facts.optimization || {};
  console.log(`  attribution_window          ${o.attribution_window || "— (null)"}`);
  console.log(`  windows differ              ${o.attribution_windows_differ ? o.attribution_windows_differ.join("  |  ") : "no"}`);
  console.log(`  credits view-throughs       ${yn(o.attribution_credits_views)}`);
  console.log(`  destination_code            ${o.destination_code || "— (null)"}`);

  // ── 4. a stage outnumbering the one above it ──
  console.log("\n【4】FUNNEL  (commit 1357838f)");
  for (const s of facts.funnel?.stages || []) {
    const pct = s.rate == null ? "—" : `${(s.rate * 100).toFixed(1)}%`;
    console.log(`  ${String(s.label).padEnd(24)} ${String(s.count).padStart(8)}  ${pct.padStart(7)}${s.more_than_inflow ? "  ⚠️ MORE THAN INFLOW" : ""}`);
  }

  // ── 4b. the attribution split: clicked vs viewed-only ──
  console.log("\n【4b】ATTRIBUTION SPLIT");
  const ec = facts.economics || {};
  if (!("results_clicked" in ec)) console.log("  no second basis reported for this campaign");
  else {
    console.log(`  results                     ${ec.results} reported = ${ec.results_clicked} clicked + ${ec.results_viewed_only} viewed-only  (${ec.results_viewed_only_pct}% never clicked)`);
    console.log(`  cost per result             ${money(ec.cpa_cents)} as reported  →  ${money(ec.result_cost_clicks_only_cents)} on clicks alone`);
    console.log(`  readable                    ${yn(ec.attribution_split_readable)}`);
  }
  const cvrMetric = (facts.benchmarks?.metrics || []).find((m) => m.key === "result_rate");
  if (cvrMetric) {
    console.log(`  graded conversion rate      ${cvrMetric.your_value}%  [${cvrMetric.basis || "as_reported"}]  → ${cvrMetric.position}`);
    if (cvrMetric.as_reported_value != null) console.log(`    as reported               ${cvrMetric.as_reported_value}%  (what it used to be graded on)`);
  }
  const bn = facts.funnel?.bottleneck;
  console.log(`  bottleneck                  ${bn ? `${bn.label} @ ${(bn.observed * 100).toFixed(2)}% [${bn.observed_basis}] vs ${(bn.baseline * 100).toFixed(2)}%` : "none found"}`);

  // ── 5. economics: the periods term ──
  console.log("\n【5】ECONOMICS  (commit bb17174c)");
  const e = facts.economics || {};
  console.log(`  results / cost per result   ${e.results ?? "—"} / ${money(e.cpa_cents)}`);
  console.log(`  break-even per result       ${money(e.break_even_result_cost_cents)}`);
  console.log(`  close rate                  ${e.close_rate ?? "— (nobody said)"}  [${e.close_rate_source || "—"}]`);
  console.log(`  retained periods            ${e.retained_periods ?? "—"}  [${e.retained_periods_source || "—"}]`);
  console.log(`  profitable                  ${yn(e.profitable)}`);

  // ── 6. the plan's commitment and value levers ──
  console.log("\n【6】PLAN  (commits d0fc0fef / 38edfa05)");
  if (!planSummary) console.log("  no Blot plan for this campaign (imported)");
  else {
    const c = planSummary.commitment;
    console.log(`  goal per result             ${money(c?.goal_cost_per_result_cents)}  [${c?.goal_cost_basis || "—"}]`);
    console.log(`  test question               ${c?.test?.question ? `"${String(c.test.question).slice(0, 70)}…"` : "—"}`);
    console.log(`  settings changed since      ${c?.since_launch?.changed?.join(", ") || "nothing"}`);
    const v = planSummary.value_levers;
    if (!v) console.log("  value_levers                null (nothing to solve)");
    else {
      console.log(`  value_levers.known          ${yn(v.known)}   missing: ${v.missing?.join(", ") || "—"}`);
      console.log(`  gross per sale/period       ${money(v.gross_per_sale_per_period_cents)}`);
      console.log(`  required_multiple           ${v.required_multiple ?? "—"}`);
      console.log(`  clears break-even           ${yn(v.clears_break_even)}`);
      console.log(`  required_price              ${money(v.required_price_cents)}`);
      if (v.example) console.log(`  worked example              at ${v.example.if_close_rate_pct}% → ${v.example.then_periods_needed} periods`);
    }
  }
  // ── 7. the plan layer on its own, against whichever plan actually carries a commitment ──
  // ⚠️ No PUSHED campaign has a commitment yet (they predate it), so the pair cannot be verified
  // end to end. buildPlanSummary is pure, so run it directly on the newest plan that has one.
  const { data: planned } = await db
    .from("campaign_plans")
    .select("id, plan_data")
    .not("plan_data->commitment", "is", null)
    .order("created_at", { ascending: false })
    .limit(1);
  const cp = planned?.[0];
  console.log(`\n【7】PLAN LAYER, DIRECT  ${cp ? `(plan ${cp.id.slice(0, 8)})` : "(no plan carries a commitment)"}`);
  if (cp) {
    const ps = buildPlanSummary(cp.plan_data);
    const c = ps?.commitment;
    console.log(`  goal per result             ${money(c?.goal_cost_per_result_cents)}  [${c?.goal_cost_basis || "—"}]`);
    console.log(`  expected results / window   ${c?.expected_results_over_window ?? "—"} over ${c?.duration_days ?? "—"}d`);
    console.log(`  test: compares / to call    ${c?.test?.compares || "—"} / ${c?.test?.results_to_call ?? "—"}  (expected per side ${c?.test?.results_per_side_expected ?? "—"})`);
    console.log(`  still_open                  ${(c?.still_open || []).length} item(s)`);
    const v = ps?.value_levers;
    if (!v) console.log("  value_levers                null");
    else {
      console.log(`  value_levers.known          ${yn(v.known)}   missing: ${v.missing?.join(", ") || "—"}`);
      console.log(`  gross per sale/period       ${money(v.gross_per_sale_per_period_cents)}`);
      console.log(`  required_multiple           ${v.required_multiple ?? "—"}`);
      console.log(`  clears break-even           ${yn(v.clears_break_even)}   break-even ${money(v.break_even_per_result_cents)}`);
      console.log(`  clears in 1 period above   ${v.close_rate_to_clear_in_one_period_pct ?? "—"}% converting`);
      if (v.example) {
        console.log(`  worked example              at ${v.example.if_close_rate_pct}% converting → ${
          v.example.clears_in_first_period ? "clears inside the first period" : `${v.example.then_periods_needed} periods`}`);
      }
      // The owner answering unlocks the rest — simulate the two facts to prove the wiring.
      const answered = buildPlanSummary(cp.plan_data, { lead_close_rate: { value: 0.25 }, retained_periods: { value: 6 } })?.value_levers;
      console.log(`  IF they answer 25% x 6mo →  known ${yn(answered?.known)}, break-even ${money(answered?.break_even_per_result_cents)}, clears ${yn(answered?.clears_break_even)}`);
      console.log(`                              source ${answered?.close_rate_source || "—"} / ${answered?.periods_source || "—"}`);
    }
  }

  console.log("");
}

async function ownerOf(campaignId) {
  const { data } = await db.from("campaign_metrics_daily").select("user_id").eq("campaign_id", campaignId).limit(1).maybeSingle();
  return data?.user_id || null;
}

main().catch((e) => { console.error(e); process.exit(1); });
