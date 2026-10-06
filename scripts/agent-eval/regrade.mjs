#!/usr/bin/env node
/**
 * Re-grade a finished replay with the CURRENT grader, without re-running any read.
 * The full reads and checks are already on disk; only judgeDay runs (a few cents a day).
 *
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/agent-eval/regrade.mjs -- --dir <replay output dir>
 *
 * Uses the brief each quiet day was given when the day file carries it (`briefUsed`).
 * Older runs did not save it, so the brief is rebuilt from the last production read's
 * analysis (its conclusions; the snapshot numbers are not on disk).
 */

import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { judgeDay } from "./judgeDay.mjs";

loadEnv({ path: ".env.local" });
const args = process.argv.slice(2);
const dir = args[args.indexOf("--dir") + 1];
const EVAL_USER = "918f4a2c-511f-40d1-ab0f-33bd5426d9b2";

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const { buildStandingBrief } = await import("@/services/analysis/morningCheck/standingBrief");
const { meterFor } = await import("@/lib/billing/credits");
const { generateObjectWithFallback } = await import("@/lib/ai/core/router");
const meter = meterFor({ userId: EVAL_USER, supabase: admin }, "agent_eval", { comped: true });

const days = fs.readdirSync(dir).filter((f) => f.startsWith("day-")).sort().map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
let lastProduction = null;
const out = [];
for (const d of days) {
  if (d.kind === "quiet") {
    const brief = d.briefUsed || buildStandingBrief({ analysis: lastProduction.fullRead, facts: null, at: lastProduction.asOf });
    const j = await judgeDay({ generateObjectWithFallback, brief, fullRead: d.fullRead, check: d.check, meter });
    out.push({ asOf: d.asOf, ok: j.ok, misses: j.misses || [], points: j.points || [], error: j.error });
    console.log(`[regrade] ${d.asOf} ${j.ok ? `${j.misses.length} miss(es)` : `ERROR ${j.error}`}`);
    for (const m of j.misses || []) console.log(`   MISS: ${m.point}`);
  } else if (d.fullRead) {
    lastProduction = d;
  }
}
fs.writeFileSync(path.join(dir, "regrade.json"), JSON.stringify(out, null, 2));
console.log(`[regrade] total misses: ${out.reduce((s, d) => s + d.misses.length, 0)} over ${out.length} quiet days`);
process.exit(0);
