#!/usr/bin/env node
/**
 * Agent eval: replay a REAL campaign day by day and measure whether the morning check
 * misses anything a full read would have caught.
 *
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/agent-eval/replay.mjs -- \
 *     --campaign <metaCampaignId> --start YYYY-MM-DD --days 8 [--budget 10] [--out dir]
 *
 * Each replayed morning:
 *   1. A FULL READ runs on that morning's data (the oracle), exactly as production would.
 *   2. The MORNING CHECK runs on the same data, working from the standing brief of the
 *      last full read that production would actually have run.
 *   3. If the check escalates, or 7 days passed (the backstop), production would have run
 *      that full read: it becomes the new brief. Otherwise it was a quiet day, and the
 *      judge compares the full read to the check. A new action or warning the check did
 *      not surface is a MISS.
 * Day 0 is the first full read (launch). The pass bar is zero misses.
 *
 * ⚠️ WRITES NOTHING TO THE REPLAYED ACCOUNT: analyzeCampaign's replay mode skips its writes,
 * and readOnlyClient blocks any it missed. ⚠️ BILLS NOBODY: every model call goes to a
 * comped meter on the dogfood account (action "agent_eval"), so the cost is visible in the
 * ledger and no one is charged. Stops when the run's cost passes --budget.
 *
 * Known limits: ad/ad-set statuses are reconstructed from spend (asOfState), learning
 * status, creative images, the plan and the landing page audit are as they are today.
 */

import fs from "node:fs";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { installShiftedClock, setMorning, RealDate } from "./shiftedClock.mjs";
import { readOnlyClient } from "./readOnlyClient.mjs";
import { judgeDay } from "./judgeDay.mjs";
import { EVAL_USER, BACKSTOP_DAYS, addDays, daysBetween, argParser, ownerAndToken, spentSince, continuityFrom } from "./evalCommon.mjs";

loadEnv({ path: ".env.local" });
installShiftedClock();


const args = process.argv.slice(2);
const arg = argParser(args);
const campaignId = arg("campaign");
const start = arg("start");
const days = Number(arg("days", "8"));
const budgetUsd = Number(arg("budget", "10"));
const outDir = arg("out", `/tmp/agent-eval-${campaignId}-${start}`);
if (!campaignId || !start) throw new Error("--campaign and --start are required");


const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);

// App modules load AFTER the env and the clock, so they see both.
const { analyzeCampaign } = await import("@/services/analysis/onDemand/analyzeCampaign");
const { runMorningCheck } = await import("@/services/analysis/morningCheck/runMorningCheck");
const { buildStandingBrief } = await import("@/services/analysis/morningCheck/standingBrief");
const { splitRead } = await import("@/services/analysis/onDemand/reason");
const { meterFor } = await import("@/lib/billing/credits");
const { generateObjectWithFallback } = await import("@/lib/ai/core/router");

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const runStart = new RealDate().toISOString();

  const { ownerId, accessToken } = await ownerAndToken(admin, campaignId);

  const { client: ro, blocked } = readOnlyClient(admin);
  const meter = meterFor({ userId: EVAL_USER, supabase: admin }, "agent_eval", { comped: true });

  const productionReads = []; // full reads production would actually have run
  let brief = null;
  let briefDay = null;
  const summary = { campaignId, start, days, quietDays: 0, escalations: 0, backstops: 0, misses: 0, errors: 0, log: [] };

  for (let i = 0; i <= days; i++) {
    const asOf = addDays(start, i);
    setMorning(asOf);
    const stepStart = new RealDate().toISOString();
    const day = { asOf, i };

    const full = await analyzeCampaign({
      adminClient: ro, userId: ownerId, accessToken, metaCampaignId: campaignId, timeZone: "America/Los_Angeles",
      replay: { asOf, priorAnalyses: continuityFrom(productionReads, splitRead), meter },
    });
    if (!full?.ok || !full.analysis) {
      day.error = `full read failed: ${full?.error || "unknown"}`;
      summary.errors++;
    } else if (i === 0) {
      day.kind = "launch";
      day.full = { verdict: full.analysis.composite_health, headline: splitRead(full.analysis.body).headline };
      productionReads.push({ at: asOf, analysis: full.analysis, facts: full.facts });
      brief = buildStandingBrief({ analysis: full.analysis, facts: full.facts, at: asOf });
      briefDay = asOf;
    } else {
      const sinceBrief = daysBetween(briefDay, asOf);
      const res = await runMorningCheck(full.facts, full.reasonCtx, brief, { daysSinceBrief: sinceBrief });
      day.check = res.ok ? res.check : { error: res.error };
      const backstop = sinceBrief >= BACKSTOP_DAYS;
      const escalated = !res.ok || res.check.full_read_needed;
      day.full = { verdict: full.analysis.composite_health, headline: splitRead(full.analysis.body).headline };
      if (escalated || backstop) {
        day.kind = escalated ? "escalated" : "backstop";
        if (escalated) summary.escalations++; else summary.backstops++;
        productionReads.push({ at: asOf, analysis: full.analysis, facts: full.facts });
        brief = buildStandingBrief({ analysis: full.analysis, facts: full.facts, at: asOf });
        briefDay = asOf;
      } else {
        day.kind = "quiet";
        summary.quietDays++;
        const judged = await judgeDay({ generateObjectWithFallback, brief, fullRead: full.analysis, check: res.check, meter });
        day.judge = judged;
        if (judged.ok) summary.misses += judged.misses.length;
        else summary.errors++;
      }
    }

    day.costUsd = Number((await spentSince(admin, stepStart)).toFixed(3));
    day.blockedWrites = [...new Set(blocked.splice(0))];
    fs.writeFileSync(`${outDir}/day-${String(i).padStart(2, "0")}-${asOf}.json`, JSON.stringify({ ...day, briefUsed: day.kind === "quiet" ? brief : null, fullRead: full?.analysis || null }, null, 2));
    summary.log.push({ asOf, kind: day.kind || "error", costUsd: day.costUsd, misses: day.judge?.misses?.length ?? null, blocked: day.blockedWrites.length });
    const total = await spentSince(admin, runStart);
    console.log(`[eval] ${asOf} ${day.kind || "ERROR"}  cost $${day.costUsd}  total $${total.toFixed(2)}${day.judge?.misses?.length ? `  MISSES ${day.judge.misses.length}` : ""}${day.error ? `  ${day.error}` : ""}`);
    summary.totalCostUsd = Number(total.toFixed(3));
    fs.writeFileSync(`${outDir}/summary.json`, JSON.stringify(summary, null, 2));
    if (total >= budgetUsd) {
      console.log(`[eval] budget $${budgetUsd} reached, stopping after ${asOf}`);
      break;
    }
  }
  console.log(`[eval] done: ${summary.quietDays} quiet, ${summary.escalations} escalated, ${summary.backstops} backstop, ${summary.misses} misses, ${summary.errors} errors, $${summary.totalCostUsd}. Output: ${outDir}`);
}

main().then(() => process.exit(0)).catch((err) => { console.error("[eval] crashed:", err); process.exit(1); });
