#!/usr/bin/env node
/**
 * How much do two FULL reads of the same morning disagree? The answer key's own noise.
 *
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/agent-eval/oracleNoise.mjs -- \
 *     --campaign <id> --from <replay output dir> --days 2026-08-24,2026-08-27 [--graders 3]
 *
 * For each day it runs a second full read (B) with the same data and the same production
 * history the saved read (A) had, then grades B against A with the same grader the check
 * faces. If B "misses" what A said as often as the check does, the check's misses on those
 * points are within the noise of the answer key, and the bar needs adjusting, not the check.
 */

import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { installShiftedClock, setMorning, RealDate } from "./shiftedClock.mjs";
import { readOnlyClient } from "./readOnlyClient.mjs";
import { judgeDay } from "./judgeDay.mjs";
import { EVAL_USER, argParser, ownerAndToken, spentSince, continuityFrom } from "./evalCommon.mjs";

loadEnv({ path: ".env.local" });
installShiftedClock();

const arg = argParser(process.argv.slice(2));
const campaignId = arg("campaign");
const fromDir = arg("from");
const targetDays = (arg("days") || "").split(",").filter(Boolean);
const graders = Number(arg("graders", "3"));

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const { analyzeCampaign } = await import("@/services/analysis/onDemand/analyzeCampaign");
const { buildStandingBrief } = await import("@/services/analysis/morningCheck/standingBrief");
const { splitRead } = await import("@/services/analysis/onDemand/reason");
const { meterFor } = await import("@/lib/billing/credits");
const { generateObjectWithFallback } = await import("@/lib/ai/core/router");

// The saved run, in order. A production read is any day the full read actually "ran".
const days = fs.readdirSync(fromDir).filter((f) => f.startsWith("day-")).sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(fromDir, f), "utf8")));
const isProduction = (d) => d.kind && d.kind !== "quiet" && d.fullRead;

/** Read B in the shape the grader reads a check in, so the comparison is like for like. */
const asCheck = (b) => ({
  morning_note: b.body,
  what_would_differ: (b.recommendations || []).map((r) => `${r.urgency}: ${r.title}. ${r.why}`).join("\n"),
});

async function main() {
  const runStart = new RealDate().toISOString();
  const { ownerId, accessToken } = await ownerAndToken(admin, campaignId);
  const { client: ro } = readOnlyClient(admin);
  const meter = meterFor({ userId: EVAL_USER, supabase: admin }, "agent_eval", { comped: true });
  const results = [];

  for (const asOf of targetDays) {
    const idx = days.findIndex((d) => d.asOf === asOf);
    const prior = days.slice(0, idx).filter(isProduction);
    const last = prior.at(-1);
    const readA = days[idx].fullRead;
    setMorning(asOf);
    const b = await analyzeCampaign({
      adminClient: ro, userId: ownerId, accessToken, metaCampaignId: campaignId, timeZone: "America/Los_Angeles",
      replay: { asOf, priorAnalyses: continuityFrom(prior.map((d) => ({ at: d.asOf, analysis: d.fullRead })), splitRead), meter },
    });
    if (!b?.ok) { console.log(`[noise] ${asOf} read B failed: ${b?.error}`); continue; }
    const brief = buildStandingBrief({ analysis: last.fullRead, facts: b.facts, at: last.asOf });
    const grades = [];
    for (let g = 0; g < graders; g++) {
      grades.push(await judgeDay({ generateObjectWithFallback, brief, fullRead: readA, check: asCheck(b.analysis), meter }));
    }
    const counts = grades.map((j) => (j.ok ? j.misses.length : "err"));
    results.push({ asOf, readB: b.analysis, grades });
    console.log(`[noise] ${asOf} read B vs read A: misses per grader ${counts.join("/")}`);
    for (const m of grades[0].misses || []) console.log(`   B MISSED: ${m.point}`);
    const urg = (r) => (r.recommendations || []).map((x) => `${x.urgency}:${x.title}`).join(" | ");
    console.log(`   A recs: ${urg(readA)}\n   B recs: ${urg(b.analysis)}`);
  }
  fs.writeFileSync(path.join(fromDir, "oracle-noise.json"), JSON.stringify(results, null, 2));
  console.log(`[noise] done, $${(await spentSince(admin, runStart)).toFixed(2)}`);
}

main().then(() => process.exit(0)).catch((err) => { console.error("[noise] crashed:", err); process.exit(1); });
