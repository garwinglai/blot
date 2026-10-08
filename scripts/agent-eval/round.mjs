#!/usr/bin/env node
/**
 * One test round on a campaign: replay.mjs, plus an optional PLANTED problem and the
 * two-read answer key.
 *
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/agent-eval/round.mjs -- \
 *     --campaign <metaCampaignId> --start YYYY-MM-DD --days 4 [--plant tracking:YYYY-MM-DD]
 *     [--two-reads] [--graders 2] [--budget 6] [--out dir]
 *
 * Each morning: a full read (the oracle, exactly as production), then the morning check from
 * the standing brief. Escalation or the 7-day backstop makes that full read the new brief.
 * A quiet day is graded `--graders` times; it PASSES when a majority find no missed decision.
 * With --two-reads a second full read runs and the key is only what both reads agree on.
 * Writes nothing to the replayed account and bills nobody (comped dogfood meter), like replay.mjs.
 */

import fs from "node:fs";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { installShiftedClock, setMorning, RealDate } from "./shiftedClock.mjs";
import { readOnlyClient } from "./readOnlyClient.mjs";
import { judgeDay } from "./judgeDay.mjs";
import { installPlant } from "./plantedFetch.mjs";
import { EVAL_USER, BACKSTOP_DAYS, addDays, daysBetween, argParser, ownerAndToken, spentSince, continuityFrom } from "./evalCommon.mjs";

loadEnv({ path: ".env.local" });
installShiftedClock();

const arg = argParser(process.argv.slice(2));
const campaignId = arg("campaign");
const start = arg("start");
const days = Number(arg("days", "4"));
const graders = Number(arg("graders", "2"));
const budgetUsd = Number(arg("budget", "6"));
const twoReads = process.argv.includes("--two-reads");
const [plantKind, plantFrom] = (arg("plant") || "").split(":");
const outDir = arg("out", `/tmp/agent-eval-round-${campaignId}-${start}`);
if (!campaignId || !start) throw new Error("--campaign and --start are required");
const plant = plantKind ? installPlant({ kind: plantKind, from: plantFrom }) : null;

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const { analyzeCampaign } = await import("@/services/analysis/onDemand/analyzeCampaign");
const { runMorningCheck } = await import("@/services/analysis/morningCheck/runMorningCheck");
const { buildStandingBrief } = await import("@/services/analysis/morningCheck/standingBrief");
const { splitRead } = await import("@/services/analysis/onDemand/reason");
const { meterFor } = await import("@/lib/billing/credits");
const { generateObjectWithFallback } = await import("@/lib/ai/core/router");

const short = (a) => (a ? { verdict: a.composite_health, headline: splitRead(a.body).headline } : null);

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const runStart = new RealDate().toISOString();
  const { ownerId, accessToken } = await ownerAndToken(admin, campaignId);
  const { client: ro, blocked } = readOnlyClient(admin);
  const meter = meterFor({ userId: EVAL_USER, supabase: admin }, "agent_eval", { comped: true });
  const production = [];
  let brief = null;
  let briefDay = null;
  const summary = { campaignId, start, plant: plantKind ? `${plantKind}:${plantFrom}` : null, twoReads, graders, log: [] };
  const read = (asOf) => analyzeCampaign({
    adminClient: ro, userId: ownerId, accessToken, metaCampaignId: campaignId, timeZone: "America/Los_Angeles",
    replay: { asOf, priorAnalyses: continuityFrom(production, splitRead), meter },
  });

  for (let i = 0; i <= days; i++) {
    const asOf = addDays(start, i);
    setMorning(asOf);
    const stepStart = new RealDate().toISOString();
    const day = { asOf, i };
    const full = await read(asOf);
    if (!full?.ok || !full.analysis) throw new Error(`full read failed on ${asOf}: ${full?.error || "unknown"}`);
    day.full = short(full.analysis);

    if (i === 0) day.kind = "launch";
    else {
      const sinceBrief = daysBetween(briefDay, asOf);
      const res = await runMorningCheck(full.facts, full.reasonCtx, brief, { daysSinceBrief: sinceBrief });
      day.check = res.ok ? res.check : { error: res.error };
      if (!res.ok) day.kind = "failed_safe";
      else if (res.check.full_read_needed) day.kind = "escalated";
      else if (sinceBrief >= BACKSTOP_DAYS) day.kind = "backstop";
      else {
        day.kind = "quiet";
        day.briefUsed = brief;
        const second = twoReads ? (await read(asOf))?.analysis : null;
        if (twoReads && !second) throw new Error(`second full read failed on ${asOf}`);
        day.secondRead = second ? short(second) : null;
        day.grades = [];
        for (let g = 0; g < graders; g++) {
          day.grades.push(await judgeDay({ generateObjectWithFallback, brief, fullRead: full.analysis, secondRead: second, check: res.check, meter }));
        }
        day.passed = day.grades.filter((j) => j.ok && j.misses.length === 0).length > graders / 2;
      }
    }
    if (day.kind !== "quiet") {
      production.push({ at: asOf, analysis: full.analysis, facts: full.facts });
      brief = buildStandingBrief({ analysis: full.analysis, facts: full.facts, at: asOf });
      briefDay = asOf;
    }

    day.costUsd = Number((await spentSince(admin, stepStart)).toFixed(3));
    day.blockedWrites = [...new Set(blocked.splice(0))];
    fs.writeFileSync(`${outDir}/day-${String(i).padStart(2, "0")}-${asOf}.json`, JSON.stringify({ ...day, fullRead: full.analysis }, null, 2));
    const total = await spentSince(admin, runStart);
    const misses = day.grades ? day.grades.map((j) => (j.ok ? j.misses.length : "err")).join("/") : "";
    summary.log.push({ asOf, kind: day.kind, passed: day.passed ?? null, graderMisses: misses, costUsd: day.costUsd, blocked: day.blockedWrites.length });
    summary.totalCostUsd = Number(total.toFixed(3));
    summary.plantStats = plant;
    fs.writeFileSync(`${outDir}/summary.json`, JSON.stringify(summary, null, 2));
    console.log(`[round] ${asOf} ${day.kind}${day.kind === "quiet" ? ` ${day.passed ? "PASS" : "FAIL"} (${misses})` : ""}  $${day.costUsd}  total $${total.toFixed(2)}`);
    if (total >= budgetUsd) { console.log(`[round] budget $${budgetUsd} reached, stopping`); break; }
  }
  console.log(`[round] done $${summary.totalCostUsd}. Output: ${outDir}`);
}

main().then(() => process.exit(0)).catch((err) => { console.error("[round] crashed:", err); process.exit(1); });
