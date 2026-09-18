/** ...sendWithImages.mjs <conversationId> "<message>" [assetId:name,assetId:name] */
import { config } from "dotenv";
config({ path: ".env.local" });
import https from "node:https";
import { clients, sessionCookie } from "../campaign-scenarios/liveSession.mjs";
const BASE = "https://localhost:3000";
const [, , convId, say, spec] = process.argv;
const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });
const c = clients(process.env);
const { cookie } = await sessionCookie(c, "garwing@blot.dev");
const pairs = (spec || "").split(",").filter(Boolean).map((p) => {
  const [id, name] = p.split(":");
  return { assetId: id, imageName: name };
});
let productImages = [];
if (pairs.length) {
  const { data } = await c.admin.from("assets").select("id, source_url").in("id", pairs.map((p) => p.assetId));
  const byId = Object.fromEntries(data.map((r) => [r.id, r.source_url]));
  productImages = pairs.map((p) => ({ url: byId[p.assetId], imageName: p.imageName, assetId: p.assetId }));
}
const raw = await new Promise((res, rej) => {
  const req = https.request(new URL("/api/chat/stream", BASE), {
    method: "POST", agent, headers: { "Content-Type": "application/json", Cookie: cookie },
  }, (r) => { let s = ""; r.setEncoding("utf8"); r.on("data", (d) => { s += d; }); r.on("end", () => res(s)); });
  req.on("error", rej);
  req.end(JSON.stringify({
    model: "auto", conversationId: convId, content: say,
    mentions: { assets: pairs.map((p) => p.assetId), products: [] },
    ...(productImages.length ? { productImages } : {}),
  }));
});
const t = [...raw.matchAll(/^data: (\{.*\})$/gm)].map((m) => { try { return JSON.parse(m[1]); } catch { return null; } })
  .filter((e) => e?.type === "chunk").map((e) => e.content ?? e.text ?? e.delta ?? "").join("");
console.log(t.slice(0, 1000) || "(no text)");
