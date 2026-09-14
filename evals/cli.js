#!/usr/bin/env node
/**
 * Eval CLI.
 *
 *   npm run eval                          ← run every profile through every runner
 *   npm run eval -- --profile <id>        ← single profile
 *   npm run eval -- --runner plan         ← single runner across all profiles
 *   npm run eval -- --no-llm              ← skip LLM judges (cheaper CI runs)
 *
 * Reports go to evals/reports/<iso>.json + a console summary.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { RUNNERS } from "./runners/index.js";
import { validateProfile } from "./profiles/_profileSchema.js";
import {
  formatRunnerResult,
  formatRunSummary,
  buildJsonReport,
} from "./reportFormatter.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROFILES_DIR = path.join(__dirname, "profiles");
const REPORTS_DIR = path.join(__dirname, "reports");

function parseArgs(argv) {
  const args = { profile: null, runner: null, useLlmJudges: true, showReasoning: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--profile") args.profile = argv[++i];
    else if (a === "--runner") args.runner = argv[++i];
    else if (a === "--no-llm") args.useLlmJudges = false;
    else if (a === "--reasoning") args.showReasoning = true;
  }
  return args;
}

function loadProfiles() {
  if (!fs.existsSync(PROFILES_DIR)) return [];
  return fs
    .readdirSync(PROFILES_DIR)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const raw = JSON.parse(fs.readFileSync(path.join(PROFILES_DIR, f), "utf8"));
      const v = validateProfile(raw);
      if (!v.valid) {
        console.warn(`[eval] skipping ${f}: ${v.reason}`);
        return null;
      }
      return raw;
    })
    .filter(Boolean);
}

function ensureReportsDir() {
  if (!fs.existsSync(REPORTS_DIR)) fs.mkdirSync(REPORTS_DIR, { recursive: true });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const startedAt = new Date().toISOString();

  let profiles = loadProfiles();
  if (args.profile) {
    profiles = profiles.filter((p) => p.id === args.profile);
    if (profiles.length === 0) {
      console.error(`No profile matched --profile=${args.profile}`);
      process.exit(2);
    }
  }
  if (profiles.length === 0) {
    console.error("No profiles loaded. Add JSON files to evals/profiles/.");
    process.exit(2);
  }

  const runnerEntries = args.runner
    ? Object.entries(RUNNERS).filter(([name]) => name === args.runner)
    : Object.entries(RUNNERS);
  if (runnerEntries.length === 0) {
    console.error(`Unknown --runner. Available: ${Object.keys(RUNNERS).join(", ")}`);
    process.exit(2);
  }

  console.log(
    `[eval] ${profiles.length} profile(s) × ${runnerEntries.length} runner(s)` +
      (args.useLlmJudges ? "" : "  (LLM judges off)"),
  );

  const results = [];
  for (const profile of profiles) {
    for (const [name, fn] of runnerEntries) {
      try {
        const r = await fn({ profile, useLlmJudges: args.useLlmJudges });
        results.push(r);
        console.log(formatRunnerResult(r, { showJudgeReasoning: args.showReasoning }));
      } catch (err) {
        const errorResult = {
          runner: name,
          profile_id: profile.id,
          profile_label: profile.label,
          checks: [],
          judges: [],
          summary: {
            checks_total: 0, checks_passed: 0, checks_failed: 1,
            critical_failures: 1, judges_run: 0, judge_avg_score: null,
            passed_overall: false,
          },
          error: err.message,
        };
        results.push(errorResult);
        console.error(`✗ ${profile.id} · ${name} threw: ${err.message}`);
      }
    }
  }

  const finishedAt = new Date().toISOString();
  console.log(formatRunSummary(results));

  // Persist JSON report
  ensureReportsDir();
  const reportPath = path.join(
    REPORTS_DIR,
    `${finishedAt.replace(/[:.]/g, "-")}.json`,
  );
  const report = buildJsonReport({ results, args, startedAt, finishedAt });
  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
  console.log(`[eval] report → ${path.relative(process.cwd(), reportPath)}`);

  process.exit(report.summary.critical_failures > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error("[eval] fatal:", err);
  process.exit(1);
});
