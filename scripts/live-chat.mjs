#!/usr/bin/env node
/**
 * live-chat.mjs — drive the REAL product from the command line.
 *
 * ⚠️ WHY THIS EXISTS. Verifying ad quality "live" meant driving a browser, and the
 * browser turned out to be the slow, flaky part rather than the product: rotating
 * placeholder text invalidating element refs, `type` dropping characters mid-word,
 * a Fast Refresh recompile wiping client state, four separate runs stalling on the
 * textarea rather than on anything real. Every one of those cost minutes and Fal
 * credits and told us nothing about the ads.
 *
 * None of it was needed. Ad quality is decided server-side. This posts to the same
 * /api/chat/stream the UI posts to, so it exercises the identical path — runBlot,
 * propose_ad_scenes, build_campaign, generateOneCreative, the gates, the registers
 * — against the real account, the real database and real Fal. It is "live" in every
 * sense that matters for creative, and it takes seconds to drive.
 *
 * What it does NOT cover, and what the browser is still for: whether the plan panel,
 * ad editor and Review step actually render. Those were verified separately on
 * 2026-08-16 and are not re-verified by running this.
 *
 * ## The session
 *
 * @supabase/ssr stores the session as a CHUNKED cookie — `sb-<ref>-auth-token.0`,
 * `.1`, ... — not one cookie. A single un-chunked cookie is what made an earlier
 * attempt fail with "Invalid cookie fields". The session is minted here with the
 * admin key rather than scraped from a browser, so no login is needed at all.
 *
 * Usage:
 *   node scripts/live-chat.mjs --email garwing@blot.dev --message "Create a campaign..."
 *   node scripts/live-chat.mjs --email garwing@blot.dev --conversation <id> --message "go"
 */

import "dotenv/config";
import { config as loadEnv } from "dotenv";
import { createClient } from "@supabase/supabase-js";

loadEnv({ path: ".env.local" });

const args = process.argv.slice(2);
const opt = (n, d) => { const i = args.indexOf(`--${n}`); return i >= 0 && args[i + 1] ? args[i + 1] : d; };
const die = (m) => { console.error(`✗ ${m}`); process.exit(1); };

const EMAIL = opt("email", "garwing@blot.dev");
const MESSAGE = opt("message", null);
const CONVERSATION = opt("conversation", null);
const BASE = opt("base", "https://localhost:3000");

if (!MESSAGE) die("--message is required");

// Self-signed cert in dev (`next dev --experimental-https`).
process.env.NODE_TLS_REJECT_UNAUTHORIZED = "0";

const SUPA_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const admin = createClient(SUPA_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
const pub = createClient(SUPA_URL, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);

/** Mint a real session for this account without anyone logging in. */
async function mintSession(email) {
  const { data: link, error: e1 } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (e1) die(`generateLink: ${e1.message}`);
  const { data, error: e2 } = await pub.auth.verifyOtp({
    token_hash: link.properties.hashed_token, type: "magiclink",
  });
  if (e2) die(`verifyOtp: ${e2.message}`);
  return data.session;
}

/**
 * ⚠️ CHUNKED, and this is the whole trick. @supabase/ssr splits the session across
 * `.0`, `.1`, ... at 3180 characters — the size observed on a real logged-in
 * browser. One cookie carrying the whole value is rejected outright.
 */
const CHUNK = 3180;
function sessionCookie(session) {
  const ref = new URL(SUPA_URL).hostname.split(".")[0];
  const payload = "base64-" + Buffer.from(JSON.stringify({
    access_token: session.access_token, refresh_token: session.refresh_token,
    expires_at: session.expires_at, expires_in: session.expires_in,
    token_type: session.token_type, user: session.user,
  })).toString("base64url");
  const parts = [];
  for (let i = 0; i < payload.length; i += CHUNK) parts.push(payload.slice(i, i + CHUNK));
  return parts.map((v, i) => `sb-${ref}-auth-token.${i}=${v}`).join("; ");
}

let conversationId = CONVERSATION;
const session = await mintSession(EMAIL);
const cookie = sessionCookie(session);
console.log(`● ${EMAIL} · conversation ${CONVERSATION || "(new)"}`);

/**
 * ⚠️ THE ROUTE NEEDS AN EXISTING CONVERSATION. /api/chat/stream takes
 * { conversationId, content } and 400s without both — it does not create the row
 * itself, the client does that first. So this mirrors the client: POST a
 * conversation, then stream into it.
 */
if (!CONVERSATION) {
  const made = await fetch(`${BASE}/api/conversations`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: cookie },
    body: JSON.stringify({}),
  });
  if (!made.ok) die(`create conversation ${made.status}: ${(await made.text()).slice(0, 300)}`);
  const j = await made.json();
  conversationId = j.conversation?.id || j.id || null;
  if (!conversationId) die(`no conversation id in response: ${JSON.stringify(j).slice(0, 200)}`);
  console.log(`● created conversation ${conversationId}`);
}

const res = await fetch(`${BASE}/api/chat/stream`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: cookie },
  body: JSON.stringify({ conversationId, content: MESSAGE }),
});

if (!res.ok) die(`chat/stream ${res.status}: ${(await res.text()).slice(0, 300)}`);

/**
 * ⚠️ READ THE PERSISTED TURN, DO NOT PARSE THE STREAM. The wire format is the
 * client's contract and re-implementing it here would be a second thing to keep in
 * sync — and it is not the source of truth anyway. `chat_messages` is: the whole
 * "Done Means Durable" incident was assistant rows going missing after the stream
 * closed, so what actually landed in that table is exactly what we want to assert.
 *
 * The stream is still consumed to completion first, because the turn writes its
 * rows as it goes and abandoning the body mid-flight aborts the turn.
 */
for await (const _ of res.body) { /* drain: the turn persists as it streams */ }

const { data: rows } = await admin
  .from("chat_messages")
  .select("role, content, created_at")
  .eq("conversation_id", conversationId)
  .order("created_at", { ascending: true });

const assistant = (rows || []).filter((r) => r.role === "assistant");
const last = assistant[assistant.length - 1];
console.log(`\n${(last?.content || "(no assistant message persisted)").trim()}`);
console.log(`\n● conversation: ${conversationId}  ·  ${assistant.length} assistant turn(s)`);
