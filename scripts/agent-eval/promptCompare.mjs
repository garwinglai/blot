#!/usr/bin/env node
/**
 * Does a rewritten analyst prompt read a campaign as well as the old one?
 *
 *   npx vite-node -c scripts/vite.scripts.config.mjs scripts/agent-eval/promptCompare.mjs -- \
 *     --campaign <id> --from <replay output dir> --days 2026-08-24,2026-08-25 [--graders 2] [--tag new]
 *
 * For each day it writes one full read with the CURRENT prompt (N) from the same data and
 * history as the saved reads, then a blind panel compares N with the two saved old-prompt
 * reads of that day (A = day file, B = second-<date>.json). Labels are shuffled per grader.
 * A read "misses" a decision point when the other two both make it, so the old prompt's own
 * disagreement with itself is the yardstick. Contract checks (verdict lifted, headings on
 * the list) are deterministic.
 */

import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import { installShiftedClock, setMorning, RealDate } from "./shiftedClock.mjs";
import { readOnlyClient } from "./readOnlyClient.mjs";
import { contract, panel } from "./promptPanel.mjs";
import { EVAL_USER, argParser, ownerAndToken, spentSince, continuityFrom } from "./evalCommon.mjs";

loadEnv({ path: ".env.local" });
installShiftedClock();

const arg = argParser(process.argv.slice(2));
const campaignId = arg("campaign");
const fromDir = arg("from");
const targetDays = (arg("days") || "").split(",").filter(Boolean);
const graders = Number(arg("graders", "2"));
const tag = arg("tag", "new");

const admin = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const { analyzeCampaign } = await import("@/services/analysis/onDemand/analyzeCampaign");
const { splitRead } = await import("@/services/analysis/onDemand/reason");
const { meterFor } = await import("@/lib/billing/credits");
const { generateObjectWithFallback } = await import("@/lib/ai/core/router");

const days = fs.readdirSync(fromDir).filter((f) => f.startsWith("day-")).sort()
  .map((f) => JSON.parse(fs.readFileSync(path.join(fromDir, f), "utf8")));
const isProduction = (d) => d.kind && d.kind !== "quiet" && d.fullRead;

async function main() {
  const runStart = new RealDate().toISOString();
  const { ownerId, accessToken } = await ownerAndToken(admin, campaignId);
  const { client: ro } = readOnlyClient(admin);
  const meter = meterFor({ userId: EVAL_USER, supabase: admin }, "agent_eval", { comped: true });
  const out = [];

  for (const asOf of targetDays) {
    const idx = days.findIndex((d) => d.asOf === asOf);
    const prior = days.slice(0, idx).filter(isProduction);
    const a = days[idx].fullRead;
    const bFile = path.join(fromDir, `second-${asOf}.json`);
    const b = fs.existsSync(bFile) ? JSON.parse(fs.readFileSync(bFile, "utf8")) : null;
    const nFile = path.join(fromDir, `${tag}-${asOf}.json`);
    let n = fs.existsSync(nFile) ? JSON.parse(fs.readFileSync(nFile, "utf8")) : null;
    if (!n) {
      setMorning(asOf);
      const res = await analyzeCampaign({
        adminClient: ro, userId: ownerId, accessToken, metaCampaignId: campaignId, timeZone: "America/Los_Angeles",
        replay: { asOf, priorAnalyses: continuityFrom(prior.map((d) => ({ at: d.asOf, analysis: d.fullRead })), splitRead), meter },
      });
      if (!res?.ok) { console.log(`[compare] ${asOf} new read failed: ${res?.error}`); continue; }
      n = res.analysis;
      fs.writeFileSync(nFile, JSON.stringify(n, null, 2));
    }
    const reads = [{ who: "old-A", read: a }, ...(b ? [{ who: "old-B", read: b }] : []), { who: "new", read: n }];
    const grades = [];
    if (reads.length === 3) for (let g = 0; g < graders; g++) grades.push(await panel(reads, { meter, generateObjectWithFallback }));
    const day = { asOf, contract: Object.fromEntries(reads.map((r) => [r.who, contract(r.read, splitRead)])), grades };
    out.push(day);
    console.log(`\n[compare] ${asOf}`);
    for (const r of reads) {
      const c = day.contract[r.who];
      const ranks = grades.map((g) => g.find((x) => x.who === r.who)?.best_for_owner_rank).join("/");
      const misses = grades.map((g) => g.find((x) => x.who === r.who)?.missed_points.length).join("/");
      console.log(`  ${r.who.padEnd(6)} rank ${ranks || "-"}  misses ${misses || "-"}  verdict ${c.verdictChars}ch  body ${c.bodyChars}ch  offList ${c.offListHeadings.length}  inOrder ${c.inOrder}`);
    }
  }
  fs.writeFileSync(path.join(fromDir, `compare-${tag}.json`), JSON.stringify(out, null, 2));
  console.log(`\n[compare] done, $${(await spentSince(admin, runStart)).toFixed(2)}`);
}

main().then(() => process.exit(0)).catch((err) => { console.error("[compare] crashed:", err); process.exit(1); });
