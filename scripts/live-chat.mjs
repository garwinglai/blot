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
 *   node scripts/live-chat.mjs --email garwing@blot.dev --product <uuid> --message "Create a campaign for @Blot"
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

// ⚠️ THE ADS PAGE, NOT A BARE CHAT. Per-ad tools (propose_ad_regeneration,
// ask_redraw_options) only exist when the turn carries the campaign AND the ad
// the owner is looking at — the creative phase is deliberately suppressed when
// no ad is in scope (see route.js suppressCreativePhase). Passing --campaign and
// --ad-index reproduces exactly what the Regenerate button dispatches, so the
// regen path can be driven from here instead of a browser.
const CAMPAIGN = opt("campaign", null);
// ⚠️ A HINT, NOT A SELECTOR. The per-ad tools resolve the plan server-side from
// the CAMPAIGN (latest plan for that entity), so passing a --plan that belongs to
// a different campaign does not redirect them — the work lands on the campaign's
// own plan and the run reads as if it went somewhere else.
const PLAN = opt("plan", null);
const AD_INDEX = opt("ad-index", null);
// An ad DRAGGED INTO the composer — the `isReference` flag is the only thing
// that separates "copy this look" from "this is my product" once both are just
// urls (see buildProductImages).
const REF_URL = opt("ref-url", null);
// ⚠️ TYPING "@Blot" IN THE TEXT ANCHORS NOTHING. The composer resolves an @-mention
// to `mentions: { products: [<uuid>], assets: [] }` (useChatInput.js) and the route
// reads `mentions.products` — the literal "@Blot" characters in `content` are just
// characters. A run that only puts "@Blot" in the message stalls on "type @ to pick
// the product" and never reaches the beats that need a product anchored.
const PRODUCT = opt("product", null);
/**
 * ⚠️ TAPPING A CHOICE CARD IS NOT TYPING ITS LABEL. The ad-account picker resolves from
 * `extraMetadata.selectedAdAccountId`, which the composer attaches when the owner taps a
 * Choice — typing "Blot Ads Manager" into the box sends no such field and the picker asks
 * again, forever. Without this flag research never gets past the account gap from here,
 * which is a gap in the harness rather than in the product.
 */
const AD_ACCOUNT = opt("ad-account", null);
// Tapping the "which past campaign is the fair comparison" card: the campaign id rides
// extraMetadata with the baseline intent, exactly as the card sends it.
const BASELINE = opt("baseline-campaign", null);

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

// The same pageContext the chat panel composes on the campaign's Ads page:
// panel + campaignId put the turn in the creative phase, active_ad_index names
// the ad the Regenerate button was clicked on.
const pageContext = CAMPAIGN
  ? {
      panel: "plan",
      campaignId: CAMPAIGN,
      ...(PLAN ? { planId: PLAN } : {}),
      ...(AD_INDEX != null ? { active_ad_index: Number(AD_INDEX) } : {}),
    }
  : null;

const res = await fetch(`${BASE}/api/chat/stream`, {
  method: "POST",
  headers: { "Content-Type": "application/json", Cookie: cookie },
  body: JSON.stringify({
    conversationId,
    content: MESSAGE,
    // The app sends "auto" unless the owner picked a model; with none the route falls back to Sonnet
    // 4.6, so a run without it is not the chat the owner gets (dogfood 2026-10-26).
    model: opt("model", "auto"),
    ...(PRODUCT ? { mentions: { products: [PRODUCT], assets: [] } } : {}),
    ...(pageContext ? { pageContext } : {}),
    ...(AD_ACCOUNT || BASELINE ? {
      extraMetadata: {
        ...(AD_ACCOUNT ? { selectedAdAccountId: AD_ACCOUNT } : {}),
        ...(BASELINE ? { selectedCampaignId: BASELINE, selectedIntent: "campaign_baseline" } : {}),
      },
    } : {}),
    ...(REF_URL
      ? { productImages: [{ url: REF_URL, imageName: "reference ad", isReference: true }] }
      : {}),
  }),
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
let raw = "";
for await (const chunk of res.body) {
  // Kept as bytes-to-string only: this is NOT a wire-format parser. The one
  // thing read out of it is which TOOLS ran, by name, which the persisted row
  // does not record — and which tool ran is the whole question when checking
  // whether a flow asks before it spends (ask_redraw_options before
  // propose_ad_regeneration).
  raw += Buffer.from(chunk).toString("utf8");
}

const TOOL_NAMES = [...new Set([...raw.matchAll(/"toolName"\s*:\s*"([a-z_]+)"/g)].map((m) => m[1]))];

const { data: rows } = await admin
  .from("chat_messages")
  .select("role, content, metadata, created_at")
  .eq("conversation_id", conversationId)
  .order("created_at", { ascending: true });

const assistant = (rows || []).filter((r) => r.role === "assistant");
const last = assistant[assistant.length - 1];
console.log(`\n${(last?.content || "(no assistant message persisted)").trim()}`);
if (TOOL_NAMES.length) console.log(`\n● tools: ${TOOL_NAMES.join(", ")}`);
const pending = last?.metadata?.pending_action?.action || null;
if (pending) console.log(`● pending_action: ${pending}`);

// What the research checklist showed, and where the campaign stands after the turn.
const checklist = [...raw.matchAll(/data: (\{"type":"pipeline_plan".*?\})\n/g)].map((m) => {
  try { return JSON.parse(m[1]).steps || []; } catch { return []; }
}).filter((steps) => steps.length).at(-1);
if (checklist?.length) console.log(`\n● checklist:\n${checklist.map((st) => `  ${st.status === "done" ? "✓" : "…"} ${st.label}`).join("\n")}`);
if (last?.metadata?.prompt_for_choice?.type) console.log(`● card: ${last.metadata.prompt_for_choice.type}`);
const { data: conv } = await admin.from("conversations").select("metadata").eq("id", conversationId).maybeSingle();
const research = conv?.metadata?.campaign_research;
const strategy = conv?.metadata?.campaign_strategy;
if (research) {
  const open = research.continued_without_at ? "waved through" : (research.gaps || []).map((g) => g.id).join(", ") || "none";
  console.log(`● research: gaps ${open} · blind to ${(research.blind_to || []).join(", ") || "nothing"}`);
}
if (strategy?.current) console.log(`● strategy: v${strategy.current}${strategy.agreed_version === strategy.current ? ` agreed ("${strategy.agreed_owner_said}")` : " awaiting go"}`);

console.log(`\n● conversation: ${conversationId}  ·  ${assistant.length} assistant turn(s)`);
