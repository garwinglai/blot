#!/usr/bin/env node
/**
 * Old vs new analyst prompt on campaigns with no saved reads, from the SAME request.
 *
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/agent-eval/promptCompareLive.mjs -- \
 *     --runs <campaignId>@YYYY-MM-DD,<campaignId>@YYYY-MM-DD [--graders 2] [--out dir] [--refresh-new]
 *
 * For each run it rebuilds the campaign as of that morning (analyzeCampaign replay with
 * skipReason: Meta + facts, no writes, no reasoning), then sends the identical request three
 * times: twice with the old prompt (oldSystemPrompt.mjs, from the last commit) and once with
 * the current one. The blind panel (promptPanel.mjs) uses the old prompt's disagreement with
 * itself as the yardstick. Billed to the comped dogfood meter.
 */

import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { installShiftedClock, setMorning, RealDate } from "./shiftedClock.mjs";
import { readOnlyClient } from "./readOnlyClient.mjs";
import { contract, panel } from "./promptPanel.mjs";
import { OLD_SYSTEM_PROMPT } from "./oldSystemPrompt.mjs";
import { EVAL_USER, argParser, ownerAndToken, spentSince } from "./evalCommon.mjs";

loadEnv({ path: ".env.local" });
installShiftedClock();

const arg = argParser(process.argv.slice(2));
const runs = (arg("runs") || "").split(",").filter(Boolean).map((r) => { const [id, asOf] = r.split("@"); return { id, asOf }; });
const graders = Number(arg("graders", "2"));
const outDir = arg("out");
const refreshNew = process.argv.includes("--refresh-new"); // re-run only the current prompt's read
if (!runs.length || !outDir) throw new Error("--runs and --out are required");

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const { analyzeCampaign } = await import("@/services/analysis/onDemand/analyzeCampaign");
const { buildReasonRequest, splitRead, AnalysisSchema, analyzerProviderOptions, ANALYZER_MAX_OUTPUT_TOKENS } = await import("@/services/analysis/onDemand/reason");
const { meterFor } = await import("@/lib/billing/credits");
const { generateObjectWithFallback } = await import("@/lib/ai/core/router");

async function read(system, messages, meter) {
  const { object } = await generateObjectWithFallback("campaignRead", {
    schema: AnalysisSchema, system, messages, maxOutputTokens: ANALYZER_MAX_OUTPUT_TOKENS, meter, providerOptionsFor: analyzerProviderOptions,
  });
  return object;
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const runStart = new RealDate().toISOString();
  const { client: ro } = readOnlyClient(admin);
  const meter = meterFor({ userId: EVAL_USER, supabase: admin }, "agent_eval", { comped: true });
  const out = [];

  for (const { id, asOf } of runs) {
    const file = path.join(outDir, `${id}-${asOf}.json`);
    let reads = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")).reads : null;
    if (reads && refreshNew) {
      // Prompt changed: keep the two old reads, write only a fresh new one from the same morning.
      const { ownerId, accessToken } = await ownerAndToken(admin, id);
      setMorning(asOf);
      const data = await analyzeCampaign({
        adminClient: ro, userId: ownerId, accessToken, metaCampaignId: id, timeZone: "America/Los_Angeles",
        replay: { asOf, priorAnalyses: null, meter, skipReason: true },
      });
      const { system, messages } = buildReasonRequest(data.facts, data.reasonCtx);
      reads = [...reads.filter((r) => r.who !== "new"), { who: "new", read: await read(system, messages, meter) }];
      const saved = JSON.parse(fs.readFileSync(file, "utf8"));
      fs.writeFileSync(file, JSON.stringify({ ...saved, reads }, null, 2));
    }
    if (!reads) {
      const { ownerId, accessToken } = await ownerAndToken(admin, id);
      setMorning(asOf);
      const data = await analyzeCampaign({
        adminClient: ro, userId: ownerId, accessToken, metaCampaignId: id, timeZone: "America/Los_Angeles",
        replay: { asOf, priorAnalyses: null, meter, skipReason: true },
      });
      if (!data?.facts) { console.log(`[live] ${id}@${asOf} could not rebuild: ${data?.error || "no facts"}`); continue; }
      const { system, messages } = buildReasonRequest(data.facts, data.reasonCtx);
      const settled = await Promise.allSettled([read(OLD_SYSTEM_PROMPT, messages, meter), read(OLD_SYSTEM_PROMPT, messages, meter), read(system, messages, meter)]);
      if (settled.some((s) => s.status !== "fulfilled")) { console.log(`[live] ${id}@${asOf} a read failed: ${settled.find((s) => s.status !== "fulfilled").reason?.message}`); continue; }
      reads = [{ who: "old-A", read: settled[0].value }, { who: "old-B", read: settled[1].value }, { who: "new", read: settled[2].value }];
      const f = data.facts;
      fs.writeFileSync(file, JSON.stringify({ id, asOf, shape: { objective: f.objective_profile?.result_label, state: f.campaign_state, status: f.status, trust: f.measurement?.trust, delivering: f.recency?.delivering_now }, reads }, null, 2));
    }
    const grades = [];
    for (let g = 0; g < graders; g++) grades.push(await panel(reads, { meter, generateObjectWithFallback }));
    const run = { id, asOf, contract: Object.fromEntries(reads.map((r) => [r.who, contract(r.read, splitRead)])), grades };
    out.push(run);
    console.log(`\n[live] ${id}@${asOf}  ${JSON.stringify(JSON.parse(fs.readFileSync(file, "utf8")).shape)}`);
    for (const r of reads) {
      const c = run.contract[r.who];
      const ranks = grades.map((g) => g.find((x) => x.who === r.who)?.best_for_owner_rank).join("/");
      const misses = grades.map((g) => g.find((x) => x.who === r.who)?.missed_points.length).join("/");
      console.log(`  ${r.who.padEnd(6)} rank ${ranks}  misses ${misses}  verdict ${c.verdictChars}ch  body ${c.bodyChars}ch  findings ${c.findingsFormat ? c.findings.length : "no"}  glance ${c.glance.join("/") || "none"}${c.glanceInVerdict ? " LEAKED" : ""}  health ${r.read.composite_health}`);
    }
    fs.writeFileSync(path.join(outDir, refreshNew ? "compare-live-refresh.json" : "compare-live.json"), JSON.stringify(out, null, 2));
  }
  console.log(`\n[live] done, $${(await spentSince(admin, runStart)).toFixed(2)}`);
}

main().then(() => process.exit(0)).catch((err) => { console.error("[live] crashed:", err); process.exit(1); });
