#!/usr/bin/env node
/**
 * Play scripted owners through a real campaign conversation on the running dev server,
 * then grade what was saved. Each run starts from the test account's own data, undoes the
 * facts it saved when it ends, and stops before the shots are approved, since approval
 * starts paid image generation.
 *
 *   npx vite-node --config vitest.config.js scripts/campaign-scenarios/run.mjs --scenario late-answers,pushback
 *   npx vite-node --config vitest.config.js scripts/campaign-scenarios/run.mjs --account research-e2e@blot.dev --out /tmp/runs
 *   npx vite-node --config vitest.config.js scripts/campaign-scenarios/run.mjs --scenario you-pick --repeat 3
 *
 * Every run starts at once, except `serial` runs, which queue per account because they
 * share its lifetime value. Each report is written to --out as <scenario>.md, and --repeat
 * runs each scenario that many times, to see whether the same owner gets the same plan.
 */
import fs from "node:fs";
import path from "node:path";
import { config as loadEnv } from "dotenv";
import { clients, sessionCookie, openConversation, sendTurn } from "./liveSession.mjs";
import { SCENARIOS, GO, CONTINUE } from "./scenarios.mjs";
import { gradeRun } from "./checks.mjs";

loadEnv({ path: ".env.local" });
const argv = process.argv.slice(2);
const opt = (n, d = null) => { const i = argv.indexOf(`--${n}`); return i >= 0 ? argv[i + 1] : d; };
const BASE = opt("base", "https://localhost:3000");
const OUT = opt("out", "/tmp/campaign-scenarios");
const MAX_TURNS = 16;
const PRODUCT_FIELDS = "margin_percent, product_type, cost_cents, product_url";
const db = clients(process.env);

const picked = SCENARIOS.filter((s) => (!opt("scenario") || opt("scenario").split(",").includes(s.name)) && (!opt("account") || s.account.email === opt("account")));
const REPEAT = Math.max(1, Number(opt("repeat", 1)));
const wanted = picked.flatMap((s) => Array.from({ length: REPEAT }, (_, i) => (i ? { ...s, name: `${s.name}-${i + 1}` } : s)));

function stepOf(meta, lastBlotMeta) {
  if (lastBlotMeta?.build_method_choice) return "method";
  const r = meta?.campaign_research;
  if (!r?.sections) return "intake";
  if (r.gaps?.length && !r.continued_without_at) return "gaps";
  const s = meta?.campaign_strategy;
  return !s?.current || s.agreed_version !== s.current ? "strategy" : "creatives";
}

function tap(blot, kind) {
  if (kind === GO) return [...(blot || "").matchAll(/\[([^\]]+)\]\(\/action\/go\)/g)].at(-1)?.[1] || null;
  const say = [...(blot || "").matchAll(/\]\(\/action\/say\?text=([^)]+)\)/g)].map((m) => decodeURIComponent(m[1]));
  return say.find((t) => /continue without/i.test(t)) || null;
}

/** Blot's replies to the owner's latest message. Rows are matched by order, not by this machine's clock, which drifts from the database's. */
async function snapshot(conversationId) {
  const [{ data: conv }, { data: rows }] = await Promise.all([
    db.admin.from("conversations").select("metadata").eq("id", conversationId).maybeSingle(),
    db.admin.from("chat_messages").select("role, content, metadata, created_at").eq("conversation_id", conversationId).order("created_at"),
  ]);
  const lastOwner = (rows || []).findLastIndex((r) => r.role === "user");
  const blotRows = (rows || []).slice(lastOwner + 1).filter((r) => r.role === "assistant");
  return {
    meta: conv?.metadata || {}, blot: blotRows.map((r) => r.content).join("\n\n---\n\n"), lastBlotMeta: blotRows.at(-1)?.metadata,
    model: blotRows.map((r) => r.metadata?.served_by?.model).filter(Boolean).join(", ") || "none",
  };
}

/** A copy of the product for one run, so runs saving its margin at the same time can't collide. */
async function cloneProduct(productId, label) {
  const { data: row } = await db.admin.from("products").select("*").eq("id", productId).single();
  const { id: _id, created_at: _at, ...copy } = row;
  const { data } = await db.admin.from("products").insert({ ...copy, shopify_product_id: `e2e-${label}-${Date.now()}` }).select("id").single();
  return data.id;
}

/** One session per account: minting a new magic link voids the one before it, so parallel runs share. */
const sessions = new Map();
const sessionFor = (email) => {
  if (!sessions.has(email)) sessions.set(email, sessionCookie(db, email));
  return sessions.get(email);
};

async function runScenario(scenario) {
  const account = { ...scenario.account };
  const says = Object.fromEntries(Object.entries(scenario.says).map(([k, v]) => [k, [...v]]));
  const { userId, cookie } = await sessionFor(account.email);
  if (account.cloneProduct) account.productId = await cloneProduct(account.productId, scenario.name);
  const { data: productBefore } = await db.admin.from("products").select(PRODUCT_FIELDS).eq("id", account.productId).single();
  if (scenario.serial) await db.admin.from("business_economics").update({ ltv_cents: null }).eq("user_id", userId);
  const startedAt = new Date().toISOString();
  const conversationId = await openConversation(BASE, cookie);
  const turns = [];
  let prev = { meta: {}, lastBlotMeta: null };
  let owner = { content: `Create a campaign for @${account.title}`, mentions: { products: [account.productId], assets: [] } };
  let stopped = `ran out of turns (${MAX_TURNS})`;
  let sameStep = 0;

  try {
    for (let n = 1; n <= MAX_TURNS; n += 1) {
      const step = stepOf(prev.meta, prev.lastBlotMeta);
      console.log(`  [${scenario.name}] turn ${n} (${step}) owner: ${owner.content}`);
      const wire = await sendTurn(BASE, cookie, { conversationId, ...owner });
      const now = await snapshot(conversationId);
      const stepAfter = stepOf(now.meta, now.lastBlotMeta);
      const drafted = (m) => Math.max(0, ...((m?.approved_ad_scenes?.scenes) || []).map((s) => Date.parse(s.drafted_at || 0)));
      const turn = {
        n, step, stepAfter, owner: owner.content, blot: now.blot, model: now.model, seconds: wire.seconds, thinking: wire.thinking,
        strategyChanged: (now.meta.campaign_strategy?.current || 0) !== (prev.meta.campaign_strategy?.current || 0),
        shotsDrafted: drafted(now.meta) > drafted(prev.meta),
        closeRatePct: now.meta.campaign_research?.intake?.close_rate_pct ?? null,
        strategyAds: (now.meta.campaign_strategy?.versions || []).find((v) => v.n === now.meta.campaign_strategy?.current)?.strategy?.ads || [],
      };
      turns.push(turn);
      console.log(`  [${scenario.name}] turn ${n} -> ${stepAfter} in ${wire.seconds}s on ${now.model}`);
      sameStep = stepAfter === step && !turn.strategyChanged && !turn.shotsDrafted ? sameStep + 1 : 0;
      if (sameStep >= 3) { stopped = `stuck at ${stepAfter}`; break; }
      prev = now;

      if (stepAfter === "method") { owner = { content: "Go ahead and build it.", extraMetadata: { buildMethod: "blot" } }; continue; }
      const next = says[stepAfter]?.shift() ?? ({ gaps: CONTINUE, strategy: GO, creatives: GO }[stepAfter] || null);
      if (!next) { stopped = `no answer scripted for ${stepAfter}`; break; }
      if (stepAfter === "creatives" && next === GO) { stopped = turn.shotsDrafted || drafted(now.meta) ? "shots ready" : "no shots drafted"; break; }
      const tapped = next === GO || next === CONTINUE ? tap(now.blot, next) : null;
      owner = { content: tapped || (next === GO ? "Looks good, go ahead." : next === CONTINUE ? "Continue without these" : next) };
      if ((next === GO || next === CONTINUE) && !tapped) turn.missingTab = next;
    }
  } finally {
    if (account.cloneProduct) await db.admin.from("products").delete().eq("id", account.productId);
    else if (scenario.serial) await db.admin.from("products").update(productBefore).eq("id", account.productId);
  }

  const [{ data: econ }, { data: ledger }] = await Promise.all([
    db.admin.from("business_economics").select("ltv_cents").eq("user_id", userId).maybeSingle(),
    db.admin.from("credit_ledger").select("est_cost_usd").eq("user_id", userId).gte("created_at", startedAt),
  ]);
  if (scenario.serial) await db.admin.from("business_economics").update({ ltv_cents: null }).eq("user_id", userId);
  const final = {
    stopped, research: prev.meta.campaign_research, strategy: prev.meta.campaign_strategy, ltvCents: econ?.ltv_cents ?? null,
    product: savedDuringRun(prev.meta), costUsd: (ledger || []).reduce((a, r) => a + Number(r.est_cost_usd || 0), 0),
  };
  return { scenario, conversationId, turns, final, grades: gradeRun({ turns, scenario, final }) };
}

/** The product row is restored or deleted before grading, so what the run saved is read from its last research. */
function savedDuringRun(meta) {
  const p = meta?.campaign_research?.sections?.product || {};
  return { margin_percent: p.margin_pct ?? null, product_type: p.type ?? null };
}

/** The test the recorded strategy runs, on one line, so repeated runs can be compared. */
function designLine(record) {
  const v = record?.versions?.find((x) => x.n === record.current);
  if (!v) return "no strategy recorded";
  const { strategy: s, math: m, warnings } = v;
  const plan = s.test_plan ? `compares ${s.test_plan.compares} on ${s.test_plan.judged_on}: "${s.test_plan.question}"` : "no test plan";
  return [
    `${s.objective} · $${s.daily_budget_cents / 100}/day · ${s.duration_days} days · ${m.ad_count} ads, ${m.angle_count} angles`,
    `${plan} · about ${m.results_per_side ?? "?"} per side (call possible by day ${m.days_until_results_call ?? "?"}) · ${m.results_over_test ?? "?"} results over the test`,
    `warnings: ${(warnings || []).map((w) => w.code).join(", ") || "none"}`,
  ].join("\n");
}

function writeReport({ scenario, conversationId, turns, final, grades }) {
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, `${scenario.name}.md`);
  const body = [
    `# ${scenario.name} (${scenario.account.email})`,
    `conversation ${conversationId} · stopped: ${final.stopped} · $${final.costUsd.toFixed(2)}`,
    "", "## Design", designLine(final.strategy),
    "", "## Grades", ...(grades.length ? grades.map((g) => `- ${g.level} ${g.name}: ${g.detail}`) : ["- all checks passed"]),
    "", "## Turns",
    ...turns.flatMap((t) => [
      `### ${t.n}. ${t.step} -> ${t.stepAfter} (${t.seconds}s on ${t.model})${t.missingTab ? ` MISSING TAB ${t.missingTab}` : ""}`,
      `thinking: ${[...new Set(t.thinking)].join(" | ") || "none"}`, "", `**OWNER:** ${t.owner}`, "", `**BLOT:**\n${t.blot || "(nothing saved)"}`, "",
    ]),
  ].join("\n");
  fs.writeFileSync(file, body);
  return file;
}

async function runAndReport(scenario) {
  console.log(`● ${scenario.name} started`);
  try {
    const run = await runScenario(scenario);
    const file = writeReport(run);
    const fails = run.grades.filter((g) => g.level === "FAIL").length;
    console.log(`● ${scenario.name}: ${fails ? `${fails} FAIL` : "pass"}, ${run.grades.length - fails} warn · ${run.final.stopped} · $${run.final.costUsd.toFixed(2)} · ${file}`);
    console.log(`  ${designLine(run.final.strategy).replace(/\n/g, "\n  ")}`);
  } catch (err) {
    console.log(`● ${scenario.name}: ERROR ${err.message}`);
  }
}

// Serial runs share an account's lifetime value, so they queue per account; the rest start together.
const serialLanes = Object.values(Object.groupBy(wanted.filter((s) => s.serial), (s) => s.account.email));
await Promise.all([
  ...wanted.filter((s) => !s.serial).map(runAndReport),
  ...serialLanes.map(async (lane) => { for (const s of lane) await runAndReport(s); }),
]);
