#!/usr/bin/env node
/**
 * Current fact view vs the SLIM one (factView/slimFacts.js), from the same morning.
 *
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/agent-eval/factViewCompare.mjs -- \
 *     --runs <campaignId>@YYYY-MM-DD,... --out dir [--graders 2] [--plant dormant:YYYY-MM-DD] [--refresh-slim]
 *
 * Each morning is rebuilt once (replay, skipReason: Meta + facts, no writes), then read three
 * times from the identical context: twice with the current view, once with the slim view. The
 * blind panel (promptPanel.mjs) uses the current view's disagreement with itself as the yardstick,
 * the same method that judged the prompt rewrite. A --plant applies to every run in the call.
 * Billed to the comped dogfood meter.
 */

import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { installShiftedClock, setMorning, RealDate } from "./shiftedClock.mjs";
import { readOnlyClient } from "./readOnlyClient.mjs";
import { contract, panel } from "./promptPanel.mjs";
import { installPlant } from "./plantedFetch.mjs";
import { EVAL_USER, argParser, ownerAndToken, spentSince } from "./evalCommon.mjs";

loadEnv({ path: ".env.local" });
installShiftedClock();

const arg = argParser(process.argv.slice(2));
const runs = (arg("runs") || "").split(",").filter(Boolean).map((r) => { const [id, asOf] = r.split("@"); return { id, asOf }; });
const graders = Number(arg("graders", "2"));
const outDir = arg("out");
if (!runs.length || !outDir) throw new Error("--runs and --out are required");
if (arg("plant")) { const [kind, from] = arg("plant").split(":"); installPlant({ kind, from }); }

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const { analyzeCampaign } = await import("@/services/analysis/onDemand/analyzeCampaign");
const { buildReasonRequest, splitRead, AnalysisSchema, analyzerProviderOptions, ANALYZER_MAX_OUTPUT_TOKENS } = await import("@/services/analysis/onDemand/reason");
const { meterFor } = await import("@/lib/billing/credits");
const { generateObjectWithFallback } = await import("@/lib/ai/core/router");

const read = async ({ system, messages }, meter) => (await generateObjectWithFallback("campaignRead", {
  schema: AnalysisSchema, system, messages, maxOutputTokens: ANALYZER_MAX_OUTPUT_TOKENS, meter, providerOptionsFor: analyzerProviderOptions,
})).object;

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const runStart = new RealDate().toISOString();
  const { client: ro } = readOnlyClient(admin);
  const meter = meterFor({ userId: EVAL_USER, supabase: admin }, "agent_eval", { comped: true });

  for (const { id, asOf } of runs) {
    const file = path.join(outDir, `${id}-${asOf}.json`);
    let saved = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : null;
    const refresh = saved && process.argv.includes("--refresh-slim"); // slim view changed: keep the current reads
    if (!saved || refresh) {
      const { ownerId, accessToken } = await ownerAndToken(admin, id);
      setMorning(asOf);
      const data = await analyzeCampaign({
        adminClient: ro, userId: ownerId, accessToken, metaCampaignId: id, timeZone: "America/Los_Angeles",
        replay: { asOf, priorAnalyses: null, meter, skipReason: true },
      });
      if (!data?.facts) { console.log(`[views] ${id}@${asOf} could not rebuild: ${data?.error || "no facts"}`); continue; }
      const current = buildReasonRequest(data.facts, data.reasonCtx);
      const slim = buildReasonRequest(data.facts, { ...data.reasonCtx, factView: "slim" });
      const settled = await Promise.allSettled(refresh ? [read(slim, meter)] : [read(current, meter), read(current, meter), read(slim, meter)]);
      if (settled.some((s) => s.status !== "fulfilled")) { console.log(`[views] ${id}@${asOf} a read failed: ${settled.find((s) => s.status !== "fulfilled").reason?.message}`); continue; }
      const slimRead = { who: "slim", read: settled.at(-1).value };
      saved = refresh
        ? { ...saved, reads: [...saved.reads.filter((r) => r.who !== "slim"), slimRead] }
        : { id, asOf, plant: arg("plant") || null, reads: [{ who: "current-A", read: settled[0].value }, { who: "current-B", read: settled[1].value }, slimRead] };
      fs.writeFileSync(file, JSON.stringify(saved, null, 2));
    }
    const grades = [];
    for (let g = 0; g < graders; g++) grades.push(await panel(saved.reads, { meter, generateObjectWithFallback }));
    saved.grades = grades;
    fs.writeFileSync(file, JSON.stringify(saved, null, 2));
    console.log(`\n[views] ${id}@${asOf}${saved.plant ? ` plant ${saved.plant}` : ""}`);
    for (const r of saved.reads) {
      const c = contract(r.read, splitRead);
      const ranks = grades.map((g) => g.find((x) => x.who === r.who)?.best_for_owner_rank).join("/");
      const misses = grades.map((g) => g.find((x) => x.who === r.who)?.missed_points.length).join("/");
      console.log(`  ${r.who.padEnd(9)} rank ${ranks}  misses ${misses}  body ${c.bodyChars}ch  findings ${c.findingsFormat ? c.findings.length : "no"}  health ${r.read.composite_health}`);
    }
  }
  console.log(`\n[views] done, $${(await spentSince(admin, runStart)).toFixed(2)}`);
}

main().then(() => process.exit(0)).catch((err) => { console.error("[views] crashed:", err); process.exit(1); });
