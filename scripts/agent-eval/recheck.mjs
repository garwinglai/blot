#!/usr/bin/env node
/**
 * Re-test a CHANGED morning check against full reads already on disk, without paying
 * for new ones.
 *
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/agent-eval/recheck.mjs -- \
 *     --campaign <id> --start YYYY-MM-DD --days 8 --from <replay output dir> [--graders 3] [--budget 6] [--out dir] [--two-reads]
 *
 * Each morning it rebuilds the inputs (Meta + facts, free: analyzeCampaign replay with
 * skipReason), runs the CURRENT morning check from its own standing brief, and on a quiet
 * day grades it `--graders` times against that day's saved full read. A quiet day PASSES
 * only if a majority of graders find zero misses (one grader is noisy, see round 1).
 *
 * The escalation timeline is the new check's own: when it escalates, that day's saved full
 * read becomes the brief. Known limit: the saved full reads were written with round 1's
 * continuity, so a read may carry slightly different history than this timeline would give it.
 */

import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { installShiftedClock, setMorning, RealDate } from "./shiftedClock.mjs";
import { readOnlyClient } from "./readOnlyClient.mjs";
import { judgeDay } from "./judgeDay.mjs";
import { EVAL_USER, BACKSTOP_DAYS, addDays, daysBetween, argParser, ownerAndToken, spentSince, continuityFrom } from "./evalCommon.mjs";

loadEnv({ path: ".env.local" });
installShiftedClock();

const arg = argParser(process.argv.slice(2));
const campaignId = arg("campaign");
const start = arg("start");
const days = Number(arg("days", "8"));
const fromDir = arg("from");
const graders = Number(arg("graders", "3"));
const budgetUsd = Number(arg("budget", "6"));
const outDir = arg("out", `${fromDir}-recheck`);
const twoReads = process.argv.includes("--two-reads"); // grade only on what two full reads agree on
if (!campaignId || !start || !fromDir) throw new Error("--campaign, --start and --from are required");

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const { analyzeCampaign } = await import("@/services/analysis/onDemand/analyzeCampaign");
const { runMorningCheck } = await import("@/services/analysis/morningCheck/runMorningCheck");
const { buildStandingBrief } = await import("@/services/analysis/morningCheck/standingBrief");
const { splitRead } = await import("@/services/analysis/onDemand/reason");
const { meterFor } = await import("@/lib/billing/credits");
const { generateObjectWithFallback } = await import("@/lib/ai/core/router");

const saved = Object.fromEntries(
  fs.readdirSync(fromDir).filter((f) => f.startsWith("day-")).map((f) => {
    const d = JSON.parse(fs.readFileSync(path.join(fromDir, f), "utf8"));
    return [d.asOf, d.fullRead];
  }),
);

/**
 * A second full read of the same morning, so a quiet day is graded only on what two full
 * reads agree on. Cached to disk next to the saved reads (oracleNoise.mjs writes the same
 * kind of read), so a re-run pays only for days it has not seen.
 */
async function secondReadFor(asOf, run) {
  const file = path.join(fromDir, `second-${asOf}.json`);
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const noiseFile = path.join(fromDir, "oracle-noise.json");
  const fromNoise = fs.existsSync(noiseFile) && JSON.parse(fs.readFileSync(noiseFile, "utf8")).find((d) => d.asOf === asOf)?.readB;
  const read = fromNoise || (await run())?.analysis;
  if (read) fs.writeFileSync(file, JSON.stringify(read, null, 2));
  return read || null;
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const runStart = new RealDate().toISOString();
  const { ownerId, accessToken } = await ownerAndToken(admin, campaignId);
  const { client: ro, blocked } = readOnlyClient(admin);
  const meter = meterFor({ userId: EVAL_USER, supabase: admin }, "agent_eval", { comped: true });

  const productionReads = [];
  let brief = null;
  let briefDay = null;
  const summary = { campaignId, start, graders, quiet: 0, quietPassed: 0, escalated: 0, backstop: 0, failed: 0, log: [] };

  for (let i = 0; i <= days; i++) {
    const asOf = addDays(start, i);
    const fullRead = saved[asOf];
    if (!fullRead) { console.log(`[recheck] ${asOf} no saved full read, stopping`); break; }
    setMorning(asOf);
    const stepStart = new RealDate().toISOString();
    const day = { asOf };

    const data = await analyzeCampaign({
      adminClient: ro, userId: ownerId, accessToken, metaCampaignId: campaignId, timeZone: "America/Los_Angeles",
      replay: { asOf, priorAnalyses: continuityFrom(productionReads, splitRead), meter, skipReason: true },
    });
    if (!data?.facts) throw new Error(`could not rebuild ${asOf}: ${data?.error || "no facts"}`);

    if (i === 0) {
      day.kind = "launch";
    } else {
      const sinceBrief = daysBetween(briefDay, asOf);
      const res = await runMorningCheck(data.facts, data.reasonCtx, brief, { daysSinceBrief: sinceBrief });
      day.check = res.ok ? res.check : { error: res.error };
      if (!res.ok) { day.kind = "failed_safe"; summary.failed++; }
      else if (res.check.full_read_needed) { day.kind = "escalated"; summary.escalated++; }
      else if (sinceBrief >= BACKSTOP_DAYS) { day.kind = "backstop"; summary.backstop++; }
      else {
        day.kind = "quiet";
        summary.quiet++;
        day.briefUsed = brief;
        const secondRead = twoReads
          ? await secondReadFor(asOf, () => analyzeCampaign({
            adminClient: ro, userId: ownerId, accessToken, metaCampaignId: campaignId, timeZone: "America/Los_Angeles",
            replay: { asOf, priorAnalyses: continuityFrom(productionReads, splitRead), meter },
          }))
          : null;
        if (twoReads && !secondRead) throw new Error(`second full read failed on ${asOf}`);
        day.grades = [];
        for (let g = 0; g < graders; g++) {
          day.grades.push(await judgeDay({ generateObjectWithFallback, brief, fullRead, secondRead, check: res.check, meter }));
        }
        const clean = day.grades.filter((j) => j.ok && j.misses.length === 0).length;
        day.passed = clean > graders / 2;
        if (day.passed) summary.quietPassed++;
      }
    }
    if (day.kind !== "quiet") {
      productionReads.push({ at: asOf, analysis: fullRead, facts: data.facts });
      brief = buildStandingBrief({ analysis: fullRead, facts: data.facts, at: asOf });
      briefDay = asOf;
    }

    day.costUsd = Number((await spentSince(admin, stepStart)).toFixed(3));
    day.blockedWrites = [...new Set(blocked.splice(0))];
    fs.writeFileSync(`${outDir}/day-${String(i).padStart(2, "0")}-${asOf}.json`, JSON.stringify(day, null, 2));
    const total = await spentSince(admin, runStart);
    summary.totalCostUsd = Number(total.toFixed(3));
    const missCounts = day.grades ? day.grades.map((j) => (j.ok ? j.misses.length : "err")).join("/") : "";
    summary.log.push({ asOf, kind: day.kind, passed: day.passed ?? null, graderMisses: missCounts, costUsd: day.costUsd });
    fs.writeFileSync(`${outDir}/summary.json`, JSON.stringify(summary, null, 2));
    console.log(`[recheck] ${asOf} ${day.kind}${day.kind === "quiet" ? ` ${day.passed ? "PASS" : "FAIL"} (misses per grader ${missCounts})` : ""}  cost $${day.costUsd}  total $${total.toFixed(2)}`);
    if (total >= budgetUsd) { console.log(`[recheck] budget $${budgetUsd} reached, stopping`); break; }
  }
  console.log(`[recheck] done: ${summary.quietPassed}/${summary.quiet} quiet days passed, ${summary.escalated} escalated, ${summary.backstop} backstop, ${summary.failed} failed safe, $${summary.totalCostUsd}. Output: ${outDir}`);
}

main().then(() => process.exit(0)).catch((err) => { console.error("[recheck] crashed:", err); process.exit(1); });
