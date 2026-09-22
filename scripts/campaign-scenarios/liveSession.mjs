/**
 * Talk to the running dev server as a test account: mint a session with the admin key,
 * open a conversation, and send one turn the way the composer does.
 *
 * Built on node:https rather than fetch, because fetch drops a response that goes quiet
 * for five minutes and a strategy turn can think longer than that. Dropping it would
 * abort the turn server-side and read as a product bug.
 */
import https from "node:https";
import { createClient } from "@supabase/supabase-js";

const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });

export function clients(env) {
  const url = env.NEXT_PUBLIC_SUPABASE_URL;
  return {
    url,
    admin: createClient(url, env.SUPABASE_SECRET_KEY || env.SUPABASE_SERVICE_ROLE_KEY),
    pub: createClient(url, env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  };
}

/** @supabase/ssr reads the session from chunked cookies, `.0`, `.1`, ... at 3180 characters. */
export async function sessionCookie({ url, admin, pub }, email) {
  const { data: link, error: e1 } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (e1) throw new Error(`generateLink: ${e1.message}`);
  const { data, error: e2 } = await pub.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
  if (e2) throw new Error(`verifyOtp: ${e2.message}`);
  const s = data.session;
  const payload = "base64-" + Buffer.from(JSON.stringify({
    access_token: s.access_token, refresh_token: s.refresh_token, expires_at: s.expires_at,
    expires_in: s.expires_in, token_type: s.token_type, user: s.user,
  })).toString("base64url");
  const ref = new URL(url).hostname.split(".")[0];
  const parts = payload.match(/.{1,3180}/g);
  return { userId: s.user.id, cookie: parts.map((v, i) => `sb-${ref}-auth-token.${i}=${v}`).join("; ") };
}

export function post(base, path, cookie, body) {
  return new Promise((resolve, reject) => {
    const req = https.request(new URL(path, base), {
      method: "POST", agent, headers: { "Content-Type": "application/json", Cookie: cookie },
    }, (res) => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", (c) => { raw += c; });
      res.on("end", () => resolve({ status: res.statusCode, raw }));
    });
    req.on("error", reject);
    req.end(JSON.stringify(body));
  });
}

export async function openConversation(base, cookie) {
  const { status, raw } = await post(base, "/api/conversations", cookie, {});
  const j = JSON.parse(raw || "{}");
  const id = j.conversation?.id || j.id;
  if (status >= 300 || !id) throw new Error(`create conversation ${status}: ${raw.slice(0, 200)}`);
  return id;
}

/** One turn. The stream is read to the end and only its thinking labels are kept: tool names never reach the wire. */
export async function sendTurn(base, cookie, body) {
  const started = Date.now();
  const { status, raw } = await post(base, "/api/chat/stream", cookie, { model: "auto", ...body });
  if (status >= 300) throw new Error(`chat/stream ${status}: ${raw.slice(0, 300)}`);
  const events = [...raw.matchAll(/^data: (\{.*\})$/gm)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } }).filter(Boolean);
  return {
    seconds: Math.round((Date.now() - started) / 1000),
    thinking: events.map((e) => (e.type === "thinking" ? e.step : e.thinking)).filter((s) => typeof s === "string"),
  };
}
