#!/usr/bin/env node
/**
 * audit-reads.mjs — dump every analysis Blot has ever written, with the facts it was
 * given, so the reads can be judged by reading them.
 *
 * `campaign_health_scores.break_even_signal` carries the whole run: the lifted verdict,
 * the written body, the fact sheet the model was handed, the plan block, the advisories
 * and the landing-page reads. So a past analysis can be re-examined with no Meta call,
 * no LLM call and no credit spent — which is the only honest way to decide what a report
 * should look like before redesigning one.
 *
 * It also re-runs the REAL `splitRead` over each body, because the verdict the owner sees
 * is not the paragraph the model wrote — it is whatever that function agreed to lift, and
 * the gap between the two is invisible from either side alone.
 *
 * Read-only. Writes one markdown file per read plus an index.
 *
 * Usage:
 *   npm run audit:reads
 *   npm run audit:reads -- --out /tmp/reads --limit 40
 */

import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { writeFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { splitRead } from "@/services/analysis/onDemand/reason";
import { splitHeadline } from "@/lib/scheduler/reportCopy";

loadEnv({ path: ".env.local" });

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const die = (m) => { console.error(`✗ ${m}`); process.exit(1); };

const OUT = opt("out", "tmp/reads");
const LIMIT = Number(opt("limit", 40));

const admin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL,
  process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY,
);
if (!process.env.NEXT_PUBLIC_SUPABASE_URL) die("no NEXT_PUBLIC_SUPABASE_URL — is .env.local present?");

const money = (c) => (c == null ? "—" : `$${(c / 100).toFixed(2)}`);
const pct = (v) => (v == null ? "—" : `${(v * 100).toFixed(2)}%`);

/**
 * What the REAL splitRead did with this body, and why.
 *
 * ⚠️ IT ASKS THE FUNCTION, IT DOES NOT RE-IMPLEMENT IT. The first version of this script copied
 * splitRead's checks so it could name the reason — and then reported a stale 420-char cap after
 * the real one moved, claiming a bug that had just been fixed. A harness that measures a copy of
 * the thing measures nothing. Everything below is derived from the returned headline.
 */
function liftDiagnosis(body, lifted) {
  if (typeof body !== "string" || !body.trim()) return "no body";
  const text = body.trim();
  const brk = text.search(/\n[ \t]*\n/);
  const lead = brk === -1 ? text : text.slice(0, brk).trim();
  if (lifted && lifted === lead) return "lifted whole";
  if (lifted) return `first sentence only (lead ran ${lead.length} chars)`;
  if (brk === -1) return "NOT LIFTED: single block — no blank line to split on";
  if (/^\s*([#>|`]|[-*+]\s|\d+[.)]\s)/m.test(lead)) return "NOT LIFTED: lead carries markdown structure";
  return `NOT LIFTED: lead ran ${lead.length} chars`;
}

/** The funnel stages the model was shown, and whether each carried a benchmark to grade against. */
function funnelTable(facts) {
  const stages = facts?.funnel?.stages || [];
  if (!stages.length) return "_(no funnel on the sheet)_";
  const rows = stages.map((s) => {
    const graded = s.rateKey ? "yes" : "—";
    return `| ${s.label} | ${s.count?.toLocaleString?.() ?? s.count} | ${pct(s.rate)} | ${s.inflow ?? "—"} | ${graded} |`;
  });
  return [
    "| stage | count | rate from prior | inflow | rate has a benchmark key |",
    "|---|---|---|---|---|",
    ...rows,
  ].join("\n");
}

/** Which benchmark bands actually existed — the input detectBottleneck had to work with. */
function benchmarkBlock(facts) {
  const b = facts?.benchmark || {};
  const bands = b.bands || {};
  const keys = Object.keys(bands);
  const lines = [`- source: \`${b.source || "—"}\``, `- bands present: ${keys.length ? keys.map((k) => `\`${k}\`=${pct(bands[k])}`).join(", ") : "**NONE**"}`];
  const bn = facts?.bottleneck || facts?.funnel?.bottleneck;
  lines.push(`- bottleneck found: ${bn ? `**${bn.label}** (${pct(bn.observed)} vs ${pct(bn.baseline)}, ${Math.round(bn.shortfallPct * 100)}% short)` : "**none**"}`);
  const cmp = facts?.benchmarks?.metrics || [];
  if (cmp.length) {
    lines.push("- industry comparison block:");
    for (const m of cmp) lines.push(`  - ${m.key}: yours ${m.your_value}, range ${m.low}–${m.high} → **${m.position}**`);
  }
  return lines.join("\n");
}

/** Everything the plan block promised, so a read can be checked against it. */
function planBlock(plan) {
  if (!plan) return "_(no plan — imported campaign)_";
  const f = plan.forecast || {};
  return [
    `- objective: \`${plan.objective}\`  ·  budget: ${plan.budget || "—"}`,
    `- break-even per result: **${money(plan.break_even_cpa_cents)}**  ·  target: ${money(plan.target_cpa_cents)}  ·  expected: ${money(plan.expected_cpa_cents)} (${plan.expected_cpa_source || "no source"}, ${plan.expected_cpa_confidence || "no confidence"})`,
    `- result basis: \`${plan.result_basis || "—"}\`  ·  value per result: ${money(plan.value_per_result_cents)} (${plan.value_per_result_source || "—"})`,
    `- forecast: ${f.projected_results ?? "—"} results at ${money(f.projected_cost_per_result_cents)} on ${money(f.projected_spend_cents)}; verdict at launch \`${f.verdict_at_launch || "—"}\` from \`${f.inputs_source || "—"}\``,
    `- GOAL COST (what Blot committed to): ${plan.commitment?.goal_cost_per_result_cents ? money(plan.commitment.goal_cost_per_result_cents) : "**ABSENT — never travelled to the plan**"}`,
    `- TEST QUESTION: ${plan.commitment?.test?.question || "**ABSENT**"}`,
    `- expected funnel bands: ${plan.expected_bands ? `${plan.expected_bands.length} present` : "**ABSENT from the plan summary**"}`,
    `- living state: ${plan.living_state ? `thesis \`${plan.living_state.thesis_status}\`, phase \`${plan.living_state.phase}\`, ${plan.living_state.decided?.length || 0} decided, ${plan.living_state.watching_for?.length || 0} watching` : "_(none)_"}`,
    `- flagged risks: ${plan.flagged_risks ? plan.flagged_risks.map((r) => `${r.severity}: ${r.title}`).join("; ") : "_(none)_"}`,
  ].join("\n");
}

async function main() {
  const { data: rows, error } = await admin
    .from("campaign_health_scores")
    .select("id, user_id, campaign_id, computed_at, composite_health, break_even_signal")
    .order("computed_at", { ascending: false })
    .limit(LIMIT);
  if (error) die(error.message);
  if (!rows?.length) die("no campaign_health_scores rows");

  const names = {};
  const { data: camps } = await admin.from("campaigns").select("meta_campaign_id, name, product_id");
  for (const c of camps || []) names[c.meta_campaign_id] = c.name;

  mkdirSync(OUT, { recursive: true });
  const index = [];

  for (const [i, r] of rows.entries()) {
    const be = r.break_even_signal || {};
    const facts = be.fact_sheet || {};
    const body = be.body || "";
    const { headline: lifted } = splitRead(body);
    const lift = liftDiagnosis(body, lifted);
    // What the scheduler's notification would actually say for this read.
    const { headline: notification } = splitHeadline(be.headline || "");

    const slug = `${String(i + 1).padStart(2, "0")}-${(names[r.campaign_id] || r.campaign_id).toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40)}`;
    const md = [
      `# Read ${i + 1} — ${names[r.campaign_id] || r.campaign_id}`,
      ``,
      `- **when:** ${r.computed_at}`,
      `- **verdict grade:** \`${r.composite_health}\``,
      `- **meta campaign:** \`${r.campaign_id}\``,
      `- **body length:** ${body.length} chars`,
      ``,
      `## The verdict the owner sees`,
      ``,
      `- **stored \`headline\`:** ${be.headline ? `"${be.headline}"` : "**NULL — no verdict line rendered**"}`,
      `- **splitRead re-run now:** ${lift}`,
      `- **scheduler notification would read:** ${notification ? `"${notification}"` : '**“Your campaign report is ready” — the fallback, no verdict**'}`,
      ``,
      `## State the read was in`,
      ``,
      `- status: \`${facts.status || "—"}\`  ·  campaign_state: \`${facts.campaign_state || "—"}\`  ·  window: \`${facts.window?.source || "—"}\``,
      `- objective: \`${facts.objective_profile?.objective || "—"}\` (source \`${facts.objective_profile?.objective_source || "—"}\`), result = ${facts.objective_profile?.result_label || "—"}`,
      `- significance: ${facts.significance?.impressions ?? "—"} impr / ${facts.significance?.clicks ?? "—"} clicks / ${facts.significance?.conversions ?? "—"} results — sufficient: **${facts.significance?.sufficient}**, conversions sufficient: **${facts.significance?.conversions_sufficient}**`,
      `- learning pace: ${facts.significance?.projection?.optimization ? `${facts.significance.projection.optimization.results_per_week_at_pace}/wk = ${facts.significance.projection.optimization.pct_of_bar}% of the 50/wk bar (needs ${facts.significance.projection.optimization.delivery_multiple_to_bar}x)` : "—"}`,
      `- economics: spend ${money(facts.economics?.spend_cents)}, ${facts.economics?.results ?? "—"} results at ${money(facts.economics?.cpa_cents)}; break-even ${money(facts.economics?.breakeven_cpa_cents)}; profitable = \`${facts.economics?.profitable}\``,
      `- measurement: ${facts.measurement ? `state \`${facts.measurement.state}\`, trust \`${facts.measurement.trust}\`` : "_(not checked)_"}`,
      `- page speed: ${facts.page_speed ? `${facts.page_speed.source || "?"}, arrival ${facts.page_speed.arrival ? `${facts.page_speed.arrival.lost_pct}% lost, worse than expected: ${facts.page_speed.arrival.worse_than_expected}` : "none"}` : "_(none)_"}`,
      `- plausibility: ${facts.plausibility ? "**PRESENT — contradictory numbers**" : "_(clean)_"}`,
      ``,
      `## The funnel it was shown`,
      ``,
      funnelTable(facts),
      ``,
      `### Benchmarks available to grade it`,
      ``,
      benchmarkBlock(facts),
      ``,
      `## The plan it was graded against`,
      ``,
      planBlock(be.plan),
      ``,
      `## Cards this read produced`,
      ``,
      `- advisories: ${(be.advisories || []).length}`,
      ...(be.advisories || []).map((a) => `  - [${a.kind || "?"}] **${a.title}** — ${a.why}${a.page_url ? ` (page: ${a.page_url})` : ""}`),
      `- landing pages read: ${(be.landing_pages || []).length}`,
      ``,
      `## The written read`,
      ``,
      "---",
      ``,
      body || "_(empty)_",
      ``,
      "---",
    ].join("\n");

    writeFileSync(path.join(OUT, `${slug}.md`), md);
    index.push({
      n: i + 1,
      file: `${slug}.md`,
      when: r.computed_at.slice(0, 16),
      campaign: names[r.campaign_id] || r.campaign_id,
      grade: r.composite_health,
      chars: body.length,
      lift,
      results: facts.significance?.conversions ?? null,
      bands: Object.keys(facts.benchmark?.bands || {}).length,
      bottleneck: !!(facts.bottleneck || facts.funnel?.bottleneck),
      cards: (be.advisories || []).length,
    });
  }

  const idx = [
    `# Every analysis Blot has written (${rows.length})`,
    ``,
    `| # | when | campaign | grade | body | verdict lift | results | benchmark bands | bottleneck | cards |`,
    `|---|---|---|---|---|---|---|---|---|---|`,
    ...index.map((r) => `| [${r.n}](${r.file}) | ${r.when} | ${r.campaign} | ${r.grade} | ${r.chars} | ${r.lift.startsWith("NOT LIFTED") ? `**${r.lift}**` : r.lift} | ${r.results ?? "—"} | ${r.bands} | ${r.bottleneck ? "yes" : "**no**"} | ${r.cards} |`),
    ``,
    `## Roll-up`,
    ``,
    `- verdict lifted: **${index.filter((r) => !r.lift.startsWith("NOT LIFTED") && r.lift !== "no body").length}/${index.length}**`,
    `- lifted whole: **${index.filter((r) => r.lift === "lifted whole").length}**  ·  degraded to first sentence: **${index.filter((r) => r.lift.startsWith("first sentence")).length}**  ·  lost to length: **${index.filter((r) => /^NOT LIFTED: lead ran/.test(r.lift)).length}**`,
    `- reads with any benchmark band: **${index.filter((r) => r.bands > 0).length}/${index.length}**`,
    `- reads where a bottleneck was localized: **${index.filter((r) => r.bottleneck).length}/${index.length}**`,
    `- reads with enough results to price one (>=10): **${index.filter((r) => (r.results ?? 0) >= 10).length}/${index.length}**`,
  ].join("\n");
  writeFileSync(path.join(OUT, "index.md"), idx);
  console.log(idx);
  console.log(`\n→ ${rows.length} reads written to ${OUT}/`);
}

main().catch((e) => die(e.stack || e.message));
