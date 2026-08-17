#!/usr/bin/env node
/**
 * live-campaign.mjs — run a whole campaign build through the REAL product, headless.
 *
 * live-chat.mjs sends one turn. A campaign is a conversation: brief → angles →
 * scenes → build, with Blot asking a question or two along the way (which
 * objective, is this guarantee real, which product anchors the price). Driving
 * that by hand is what made browser testing slow, so this scripts the whole
 * exchange and prints what came back at each step.
 *
 * Same route the UI posts to, so this is the live campaign path — propose_ad_scenes
 * writes the scenes, the owner-approval beat is answered here, generateOneCreative
 * renders against the gates. What it does NOT verify is that the plan panel and ad
 * editor render; that is the browser's job and was done separately.
 *
 * ⚠️ IT ANSWERS "GO" TO WHATEVER IS ASKED. That is the point — it is a rig for
 * looking at the PICTURES across many runs, not a test of Blot's judgment. Read the
 * printed turns to see what it actually asked before trusting the set.
 *
 * Usage:
 *   node scripts/live-campaign.mjs --email garwing@blot.dev --label run1
 */

import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";

loadEnv({ path: ".env.local" });
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const die = (m) => { console.error(`✗ ${m}`); process.exit(1); };

const EMAIL = opt("email", "garwing@blot.dev");
const LABEL = opt("label", "run");
const BASE = opt("base", "https://localhost:3000");
const BRIEF = opt("brief", null);
const OUT = opt("out", "/tmp/live-campaigns");
/** What to name when Blot asks which product anchors the price. Account-specific. */
const ANCHOR = opt("anchor", "the Blot subscription at $59/month, landing on blot.dev");
/**
 * ⚠️ EVERY ACCOUNT GETS ASKED SOMETHING DIFFERENT, and the rig stalls on whatever
 * it cannot answer. Lolliday (2026-08-16) burned three runs and 44 minutes ending
 * every one on "enter your studio address above and I'll build the campaign right
 * after" — a local service legitimately needs a service area, and the nudge only
 * knew how to answer the product-anchor question. Nine turns of "yes, confirmed"
 * against a question nobody was answering, then TIMED OUT with 0.
 *
 * So this is a free-text blob of account facts repeated in EVERY nudge. Whatever
 * Blot asks that the caller can foresee goes in here once and cannot stall the run.
 */
const FACTS = opt("facts", null);
/**
 * A saved asset id to hand Blot on the FIRST turn, as if the owner typed `#` and
 * picked it. This is what reaches the image-to-image path: a shared ad Blot binds
 * as `reference.asset_id`, which becomes `referenceAdUrls` at generation.
 *
 * ⚠️ WITHOUT THIS THERE IS NO WAY TO TEST i2i FROM A SCRIPT, and the consequence
 * was worse than a gap: a lab harness "measured" the reference path by passing the
 * image as a SEED, concluded image-to-image was broken, and the conclusion stood
 * until the wiring was re-read. Only the turn carrying a real mention exercises it.
 */
const REF_ASSET = opt("ref", null);

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const admin = createClient(SUPA_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const pub = createClient(SUPA_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

const CHUNK = 3180;
async function sessionCookie(email) {
  const { data: link, error: e1 } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (e1) die(`generateLink: ${e1.message}`);
  const { data, error: e2 } = await pub.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
  if (e2) die(`verifyOtp: ${e2.message}`);
  const s = data.session;
  const ref = new URL(SUPA_URL).hostname.split(".")[0];
  const payload = "base64-" + Buffer.from(JSON.stringify({
    access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at,
    expires_in: s.expires_in, token_type: s.token_type, user: s.user,
  })).toString("base64url");
  const parts = [];
  for (let i = 0; i < payload.length; i += CHUNK) parts.push(payload.slice(i, i + CHUNK));
  return { cookie: parts.map((v, i) => `sb-${ref}-auth-token.${i}=${v}`).join("; "), userId: s.user.id };
}

/**
 * ⚠️ ONE MINT PER ACCOUNT, SHARED. `generateLink` INVALIDATES the previous link
 * for that email, so three runs starting at once race: the last to call wins and
 * the other two die on "Email link is invalid or has expired". Observed 2026-08-16
 * — two of three parallel Lolliday runs never got a session at all, which reads
 * exactly like a product failure until you check the log.
 *
 * So a batch mints once (`--mint-only`) and passes the cookie to every run. The
 * user id is decoded back out of the cookie rather than re-fetched, since it is
 * already in the payload.
 */
function userIdFromCookie(c) {
  const joined = c.split("; ").map((p) => p.slice(p.indexOf("=") + 1)).join("");
  return JSON.parse(Buffer.from(joined.replace(/^base64-/, ""), "base64url").toString()).user.id;
}

const COOKIE_IN = opt("cookie", null);
if (args.includes("--mint-only")) {
  process.stdout.write((await sessionCookie(EMAIL)).cookie);
  process.exit(0);
}
const { cookie, userId } = COOKIE_IN
  ? { cookie: COOKIE_IN, userId: userIdFromCookie(COOKIE_IN) }
  : await sessionCookie(EMAIL);

const made = await fetch(`${BASE}/api/conversations`, {
  method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: "{}",
});
if (!made.ok) die(`create conversation ${made.status}`);
const conversationId = (await made.json()).conversation?.id;
if (!conversationId) die("no conversation id");

/**
 * Send one turn and return the assistant text that actually persisted.
 *
 * `mentions` is the same wire shape the composer posts when the owner types `#`
 * and picks a saved asset — the ONLY way a library image enters a conversation,
 * and therefore the only way to reach the image-to-image path from a script.
 */
async function say(content, mentions) {
  const before = await admin.from("chat_messages").select("id", { count: "exact", head: true })
    .eq("conversation_id", conversationId).eq("role", "assistant");
  const res = await fetch(`${BASE}/api/chat/stream`, {
    method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({ conversationId, content, ...(mentions ? { mentions } : {}) }),
  });
  /**
   * ⚠️ AN EMPTY ACCOUNT IS FATAL, NOT A RETRY. Every turn 402s, so the nudge loop
   * burns nine identical requests and then waits 22 minutes for images that
   * cannot exist — 40 minutes to learn a balance was zero (garwing@blot.dev,
   * 2026-08-17). Stop on the first one and say what it costs to continue.
   */
  if (res.status === 402) {
    const body = await res.json().catch(() => ({}));
    console.error(
      `\n✗ OUT OF CREDITS on ${EMAIL} — balance ${body.balance ?? "?"}, plan ${body.plan ?? "?"}.`
      + `\n  Nothing can be generated on this account. Top it up and re-run.\n`,
    );
    process.exit(2);
  }
  if (!res.ok) return `‼ HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`;
  /**
   * ⚠️ A DROPPED STREAM MUST NOT KILL THE PROCESS. Undici throws `TypeError:
   * terminated` when the body ends abnormally, and an unhandled throw here takes
   * the whole run down mid-build. Worse, the process dying closes the socket, and
   * abort-on-client-disconnect is default-on — so the crash ABORTS THE GENERATION
   * SERVER-SIDE. Three parallel Lolliday runs on 2026-08-16 each built a plan,
   * each crashed on the final turn, and each ended with zero images that the
   * server had already started making. It reads exactly like a product failure.
   *
   * Catching it keeps the run alive to read what actually persisted, which is the
   * source of truth anyway.
   */
  try {
    for await (const _ of res.body) { /* drain: the turn persists as it streams */ }
  } catch (err) {
    console.warn(`  ⚠ stream dropped (${err?.message}) — reading what persisted`);
  }
  const { data } = await admin.from("chat_messages").select("content, created_at")
    .eq("conversation_id", conversationId).eq("role", "assistant")
    .order("created_at", { ascending: true });
  return (data || []).slice(before.count || 0).map((r) => r.content).join("\n").trim();
}

const brief = BRIEF || (
  "Create a campaign for Blot. $1,100/day, goal signups, website leads to blot.dev, "
  + "high margin software, 3 ads. Skip the budget check and the landing page audit."
);

/**
 * ⚠️ MORE TURNS THAN THE HAPPY PATH NEEDS, on purpose. Blot legitimately asks
 * clarifying questions (which objective, is this guarantee real, which product
 * anchors the price) and the count varies per run. Sending a few plain "go ahead"
 * turns after the brief absorbs whatever it asked without scripting a branch per
 * question — and each reply is printed, so a run that went somewhere odd is
 * visible rather than silently averaged in.
 */
const SCRIPT = [brief, "All good, draft the pictures.", "Build them."];
/**
 * ⚠️ THE NUDGE HAS TO ANSWER THE QUESTION, not just say go. Blot asks for a product
 * to anchor the price against ("tell me the monthly price and I'll build with that
 * as the anchor"), and a bare "go ahead" leaves it unanswered — the build then runs
 * without an anchor and renders nothing, while the reply says the ads are already
 * generating. Four nudges produced four build_campaign calls and zero images that
 * way. Carrying the answer in every nudge makes the rig unable to stall on it.
 */
const NUDGE = `Yes, confirmed. The product is ${ANCHOR}. `
  + (FACTS ? `${FACTS} ` : "")
  + "Use that as the anchor and generate all three images now.";
const MAX_TURNS = 9;

fs.mkdirSync(OUT, { recursive: true });
const startedAt = new Date().toISOString();
const log = [];
console.log(`● ${EMAIL} · ${LABEL} · conversation ${conversationId}\n`);
let built = false;
for (let i = 0; i < MAX_TURNS && !built; i += 1) {
  const msg = SCRIPT[i] || NUDGE;
  // The mention rides the first turn only, the same way the composer sends it —
  // after that it lives in conversation metadata and every turn can see it.
  const reply = await say(msg, i === 0 && REF_ASSET ? { assets: [REF_ASSET] } : null);
  console.log(`── turn ${i + 1} ▸ ${msg}\n${reply.slice(0, 700)}\n`);
  log.push({ turn: i + 1, sent: msg, reply });
  /**
   * ⚠️ MATCH WHAT IT ACTUALLY SAYS. This was two phrasings, and Blot has many:
   * "The campaign is built and the ads are live on the left" sailed past it, so
   * the rig kept nudging a finished build until Blot itself replied "It looks like
   * you may be stuck in a loop. The campaign was built several turns ago." Two
   * wasted turns per run, a false "never reported a finished build" on every batch,
   * and a warning I twice had to talk myself out of treating as a real failure.
   */
  built = /loaded in the editor|approve them and push|campaign is built|ads are generating|generating (on the left|now)|already built/i
    .test(reply);
}
if (!built) console.log("‼ never reported a finished build — see turns above");

/**
 * ⚠️ WAIT FOR THE IMAGES. They are generated ASYNCHRONOUSLY, well after the chat
 * turn returns — the reply says "they'll fill in on the left as each lands" and
 * means it. Observed on 2026-08-16: up to ~20 minutes between the plan row
 * appearing and the three creatives landing.
 *
 * Checking immediately, as this script first did, reports zero and reads as a
 * product failure. It cost two wrong bug reports before the owner asked the
 * obvious question: is it really zero, or are you not waiting? So the wait is
 * part of the measurement now, and a run that times out says TIMED OUT rather
 * than implying nothing was built.
 */
const WAIT_MS = 22 * 60 * 1000;
const POLL_MS = 30 * 1000;
const deadline = Date.now() + WAIT_MS;
let assets = [];
let planId = null;

/**
 * ⚠️ SCOPED TO THIS RUN'S PLAN, not to a time window. Campaign creatives are named
 * `creative-<first 8 of the plan id>-adN.png`, and the first version of this loop
 * ignored that — it took whatever `creative-` assets appeared after the run began.
 * On one account that is merely sloppy; running two campaigns AT ONCE it is wrong,
 * because run A happily counts run B's three images and both report success while
 * one of them rendered nothing. Reading the plan first makes each run measure only
 * its own output, which is what makes it safe to run these concurrently — and
 * concurrency is the difference between 30 minutes and 90 for a batch of three.
 */
/**
 * ⚠️ KICK THE BUILD, THE WAY A BROWSER DOES — OR WAIT ~7 MINUTES FOR NOTHING.
 *
 * build_campaign deliberately does NOT generate. It writes the work into the
 * database and returns, so the plan card renders at once; runGeneration then does
 * the work "kicked by the client, swept by cron if nobody looks". The client kick
 * is useCohortDraft's mount effect — which a headless run never fires. So every
 * run here sat idle until the `resume-creative-builds` cron, which runs every ten
 * minutes, swept it.
 *
 * Measured on 2026-08-17: 431 seconds between the build turn and the first billed
 * operation, with ZERO ledger entries in the gap — nothing was running. The images
 * themselves take about 75 seconds for three, generated three-wide. Kicking it
 * turned an 8-minute wait into 42 seconds.
 *
 * This is not a shortcut around the product: it is the SAME call the panel makes,
 * so the rig now measures what a user actually experiences instead of the cron
 * safety net. Best-effort — if it fails the cron still sweeps, just slowly.
 */
async function kickGeneration(id) {
  try {
    const res = await fetch(`${BASE}/api/cohort-drafts/${id}/run-generation`, {
      method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: "{}",
    });
    if (!res.ok) console.warn(`  ⚠ kick returned ${res.status} — falling back to the cron sweep`);
    // Drain so the request completes rather than being cut at the socket.
    await res.arrayBuffer().catch(() => {});
  } catch (err) {
    console.warn(`  ⚠ kick failed (${err?.message}) — falling back to the cron sweep`);
  }
}

let kicked = false;
process.stdout.write("● waiting for creatives");
while (Date.now() < deadline) {
  if (!planId) {
    const { data: plans } = await admin.from("campaign_plans")
      .select("id").eq("user_id", userId).gte("created_at", startedAt)
      .order("created_at", { ascending: false }).limit(1);
    planId = plans?.[0]?.id || null;
  }
  if (planId && !kicked) {
    kicked = true;
    // Not awaited: it holds the request open for the whole build, and the poll
    // below is what actually reports progress.
    kickGeneration(planId);
  }
  if (planId) {
    const { data } = await admin.from("assets")
      .select("file_name, storage_path, created_at")
      .eq("user_id", userId)
      .like("file_name", `creative-${planId.slice(0, 8)}-%`);
    assets = data || [];
    if (assets.length >= 3) break;
  }
  process.stdout.write(planId ? "." : "?");
  await new Promise((r) => setTimeout(r, POLL_MS));
}
console.log(
  assets.length >= 3 ? ` landed (plan ${planId.slice(0, 8)})`
    : planId ? ` TIMED OUT after ${WAIT_MS / 60000}min with ${assets.length} (plan ${planId.slice(0, 8)})`
      : ` NO PLAN ROW after ${WAIT_MS / 60000}min — the build never happened, see turns above`,
);
const dir = `${OUT}/${LABEL}`;
fs.mkdirSync(dir, { recursive: true });
for (const a of assets.slice(0, 3)) {
  const { data: s } = await admin.storage.from("assets").createSignedUrl(a.storage_path, 3600);
  const buf = Buffer.from(await (await fetch(s.signedUrl)).arrayBuffer());
  fs.writeFileSync(`${dir}/${a.file_name}`, buf);
  console.log(`  ✓ ${a.file_name}`);
}
fs.writeFileSync(`${dir}/turns.json`, JSON.stringify(log, null, 2));
console.log(`\n● ${dir}`);
