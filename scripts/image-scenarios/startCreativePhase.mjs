import { config } from "dotenv";
config({ path: ".env.local" });
import https from "node:https";
import { clients, sessionCookie } from "../campaign-scenarios/liveSession.mjs";
const BASE = "https://localhost:3000";
const convId = process.argv[2];
const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });
const c = clients(process.env);
const { cookie } = await sessionCookie(c, "garwing@blot.dev");
const { data: conv } = await c.admin.from("conversations").select("metadata").eq("id", convId).maybeSingle();
const planId = conv?.metadata?.active_plan_id || conv?.metadata?.plan_id;
console.log("planId:", planId, "campaign_id:", conv?.metadata?.campaign_id);
if (!planId) throw new Error("no plan on this conversation");
const raw = await new Promise((res, rej) => {
  const req = https.request(new URL("/api/blot/creative-phase/start", BASE), {
    method: "POST", agent, headers: { "Content-Type": "application/json", Cookie: cookie },
  }, (r) => { let s = ""; r.setEncoding("utf8"); r.on("data", (d) => { s += d; }); r.on("end", () => res(s)); });
  req.on("error", rej);
  req.end(JSON.stringify({ plan_id: planId }));
});
console.log(raw.slice(0, 400));
