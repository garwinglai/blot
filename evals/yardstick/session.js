/**
 * The yardstick's only door to the app: the live client the campaign scenarios already use,
 * behind an allowlist.
 *
 * ⚠️ READ AND CHAT ONLY, ENFORCED HERE (owner rule: nothing goes live without approval). The
 * simulated owner never approves a card, and this makes sure no code path can either: any
 * route outside the list throws before the request is sent. A draft's pictures are drawn by
 * run-generation, which the open page normally calls; nothing here can push or execute.
 */
import https from "node:https";
import { sessionCookie, clients } from "../../scripts/campaign-scenarios/liveSession.mjs";

const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });

/**
 * ⚠️ A STREAM THAT CLOSES WITHOUT ENDING STILL SETTLES (baseline 2026-10-30). The server closed
 * L2's stream with no 'end' and no 'error', the request's promise never settled, node ran out of
 * work and exited 0 mid-run with four scenarios unplayed. 'close' now settles it too.
 */
function post(base, path, cookie, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(new URL(path, base), { method: "POST", agent, headers: { "Content-Type": "application/json", Cookie: cookie } }, (res) => {
      let raw = "";
      let settled = false;
      const done = () => { if (!settled) { settled = true; resolve({ status: res.statusCode, raw }); } };
      res.setEncoding("utf8");
      res.on("data", (c) => { raw += c; });
      res.on("end", done);
      res.on("close", done);
      res.on("aborted", done);
    });
    req.on("error", reject);
    req.on("close", () => setTimeout(() => reject(new Error("request closed")), 0));
    req.end(JSON.stringify(body));
  });
}

const ALLOWED = [/^\/api\/conversations$/, /^\/api\/chat\/stream$/, /^\/api\/cohort-drafts\/[\w-]+\/run-generation$/];

/** Throws unless the route is one the yardstick may call. Pure. */
export function assertAllowed(path) {
  if (!ALLOWED.some((re) => re.test(path))) throw new Error(`yardstick may not call ${path}`);
}

export { clients };

/** One signed-in session per account (a new magic link voids the last, so it is shared). */
export function sessions(db) {
  const made = new Map();
  return (email) => {
    if (!made.has(email)) made.set(email, sessionCookie(db, email));
    return made.get(email);
  };
}

export function call(base, path, cookie, body) {
  assertAllowed(path);
  return post(base, path, cookie, body);
}

/** A new conversation; `campaignId` pins it to a live campaign the way a campaign thread is opened. */
export async function openConversation(base, cookie, campaignId = null) {
  const { status, raw } = await call(base, "/api/conversations", cookie, campaignId ? { campaignId } : {});
  const j = JSON.parse(raw || "{}");
  const id = j.conversation?.id || j.id;
  if (status >= 300 || !id) throw new Error(`create conversation ${status}: ${raw.slice(0, 200)}`);
  return id;
}

/** One owner turn, read to the end (abandoning the stream aborts the turn). Model "auto", as the app sends. */
export async function sendTurn(base, cookie, body) {
  const started = Date.now();
  // A dropped stream is a failed turn the judge should see, not a crashed scenario: whatever the
  // turn saved before it dropped is still read back from the database.
  const { status, raw } = await call(base, "/api/chat/stream", cookie, { model: "auto", ...body })
    .catch((err) => ({ status: 599, raw: `stream dropped: ${err.message}` }));
  const events = [...raw.matchAll(/^data: (\{.*\})$/gm)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean);
  return {
    status,
    error: status >= 300 ? raw.slice(0, 300) : null,
    seconds: Math.round((Date.now() - started) / 1000),
    thinking: events.map((e) => (e.type === "thinking" ? e.step : e.thinking)).filter((s) => typeof s === "string"),
  };
}
