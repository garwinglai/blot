#!/usr/bin/env node
/**
 * The yardstick: 20 scenarios played live against the dev server, graded blind.
 *
 *   npx vite-node -c scripts/vite.scripts.config.mjs evals/yardstick/cli.js run --arm baseline [--only P1,C1] [--max-usd 40] [--base https://localhost:3000]
 *   npx vite-node -c scripts/vite.scripts.config.mjs evals/yardstick/cli.js dry [--only P1]
 *   npx vite-node -c scripts/vite.scripts.config.mjs evals/yardstick/cli.js score --arm baseline
 *   npx vite-node -c scripts/vite.scripts.config.mjs evals/yardstick/cli.js compare --a baseline --b step2
 *
 * Results live in /tmp/yardstick/<arm>/, never the repo. Needs the dev server running.
 */
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { pick, byAccount, SCENARIOS } from "./scenarios";
import { ownerPrompt } from "./owner";
import { clients, sessions } from "./session";
import { runScenario } from "./runScenario";
import { scoreRun, compareRuns } from "./judge";
import { scoreReport, compareReport } from "./report";
import { spentSince } from "./collect";
import { ACCOUNTS } from "./accounts";

loadEnv({ path: ".env.local" });
const [cmd, ...argv] = process.argv.slice(2);
const opt = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const ROOT = "/tmp/yardstick";
const armDir = (arm) => path.join(ROOT, arm);
const only = opt("only")?.split(",") || null;
const readRuns = (arm) => fs.readdirSync(armDir(arm)).filter((d) => fs.existsSync(path.join(armDir(arm), d, "run.json")))
  .map((d) => JSON.parse(fs.readFileSync(path.join(armDir(arm), d, "run.json"), "utf8")));
const cardOf = (id) => SCENARIOS.find((s) => s.id === id);

async function run() {
  const arm = opt("arm") || "smoke";
  const out = armDir(arm);
  const db = clients(process.env);
  const session = sessions(db);
  const built = new Map();
  const maxUsd = Number(opt("max-usd", 40));
  const startedAt = new Date().toISOString();
  const userIds = new Set();
  const overBudget = async () => (await Promise.all([...userIds].map((u) => spentSince(db.admin, u, startedAt)))).reduce((a, b) => a + b, 0) > maxUsd;
  await Promise.all([...byAccount(pick(only))].map(async ([, list]) => {
    for (const scenario of list) {
      if (await overBudget()) { console.log(`[${scenario.id}] skipped: over $${maxUsd}`); continue; }
      console.log(`[${scenario.id}] start`);
      const result = await runScenario({ scenario, base: opt("base", "https://localhost:3000"), admin: db.admin, session, built, out })
        .catch((err) => ({ id: scenario.id, error: err.message }));
      if (result.error) fs.writeFileSync(path.join(out, `${scenario.id}.error.txt`), result.error);
      const { userId } = await session(ACCOUNTS[scenario.account].email);
      userIds.add(userId);
      console.log(`[${scenario.id}] ${result.error ? `ERROR ${result.error}` : `${result.skipped ? `skipped ${result.skipped}` : `${result.turns.length} turns, $${result.costUsd}, ${result.flags.length} flags`}`}`);
    }
  }));
  console.log(`done → ${out}`);
}

async function score() {
  const arm = opt("arm");
  const runs = readRuns(arm).filter((r) => !r.skipped && (!only || only.includes(r.id)));
  // A partial score (--only) merges into what was scored before, never replaces it.
  const file = path.join(armDir(arm), "scored.json");
  const before = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : [];
  const fresh = await Promise.all(runs.map(async (r) => ({ id: r.id, ...(await scoreRun(r, cardOf(r.id))) })));
  const scored = [...before.filter((s) => !fresh.some((f) => f.id === s.id)), ...fresh].sort((x, y) => x.id.localeCompare(y.id));
  fs.writeFileSync(file, JSON.stringify(scored, null, 2));
  fs.writeFileSync(path.join(armDir(arm), "report.md"), scoreReport(arm, readRuns(arm), scored));
  console.log(`report → ${path.join(armDir(arm), "report.md")}`);
}

async function compare() {
  const [a, b] = [opt("a"), opt("b")];
  const bRuns = new Map(readRuns(b).map((r) => [r.id, r]));
  const pairs = readRuns(a).filter((r) => !r.skipped && bRuns.get(r.id)?.turns && (!only || only.includes(r.id)));
  const file = path.join(ROOT, `compare-${b}-vs-${a}.md`);
  const json = file.replace(/\.md$/, ".json");
  // A partial compare (--only) merges into what was compared before, like score.
  const before = fs.existsSync(json) ? JSON.parse(fs.readFileSync(json, "utf8")) : [];
  const fresh = await Promise.all(pairs.map(async (r) => ({ id: r.id, ...(await compareRuns(r, bRuns.get(r.id), cardOf(r.id))) })));
  const results = [...before.filter((x) => !fresh.some((f) => f.id === x.id)), ...fresh].sort((x, y) => x.id.localeCompare(y.id));
  fs.writeFileSync(json, JSON.stringify(results, null, 2));
  fs.writeFileSync(file, compareReport(a, b, results));
  console.log(`report → ${file}`);
}

function dry() {
  for (const s of pick(only)) {
    console.log(`\n=== ${s.id} (${s.account}, ${s.kind}, images: ${s.images}, max ${s.maxTurns} turns)\nOPENER: ${s.opener}`);
    console.log(ownerPrompt({ scenario: s, transcript: "", last: { text: "(Blot's first reply goes here)", buttons: [], cards: [] } }));
  }
}

const COMMANDS = { run, score, compare, dry };
if (!COMMANDS[cmd]) { console.error(`usage: cli.js ${Object.keys(COMMANDS).join("|")} [options]`); process.exit(1); }
await COMMANDS[cmd]();
