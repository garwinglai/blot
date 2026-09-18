/**
 * The one thing the chat scenarios can't reach: does Blot actually PASS the
 * names into generate_creative. Needs a conversation whose angles are locked, so
 * point it at one the campaign harness has already driven to "shots ready".
 *
 * Usage: ... useImagesLive.mjs <conversationId>
 */
import { config } from "dotenv";
config({ path: ".env.local" });
import https from "node:https";
import { clients, sessionCookie } from "../campaign-scenarios/liveSession.mjs";

const BASE = "https://localhost:3000";
const convId = process.argv[2];
if (!convId) throw new Error("pass a conversationId with locked angles");
const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });

const IMG = {
  automation: { assetId: "bd0caef5-7e48-4f4a-8d10-846747a4f462", imageName: "Automation.png" },
  ad2: { assetId: "386caf9f-41a7-41e5-80c5-2816a1d35546", imageName: "creative-be8e0d3a-ad2.png" },
};

const c = clients(process.env);
const { cookie } = await sessionCookie(c, "garwing@blot.dev");
const { data: rows } = await c.admin.from("assets").select("id, source_url").in("id", Object.values(IMG).map((i) => i.assetId));
const urlById = Object.fromEntries(rows.map((r) => [r.id, r.source_url]));

function send(body) {
  return new Promise((res, rej) => {
    const req = https.request(new URL("/api/chat/stream", BASE), {
      method: "POST", agent, headers: { "Content-Type": "application/json", Cookie: cookie },
    }, (r) => { let s = ""; r.setEncoding("utf8"); r.on("data", (d) => { s += d; }); r.on("end", () => res(s)); });
    req.on("error", rej);
    req.end(JSON.stringify({ model: "auto", conversationId: convId, ...body }));
  });
}
const text = (raw) => [...raw.matchAll(/^data: (\{.*\})$/gm)]
  .map((m) => { try { return JSON.parse(m[1]); } catch { return null; } })
  .filter((e) => e?.type === "chunk").map((e) => e.content ?? e.text ?? e.delta ?? "").join("");

const turns = [
  { say: "Here's an image I might want to use", imgs: ["automation"] },
  { say: "and here's another one", imgs: ["ad2"] },
  { say: "Build ad 1 now, using the FIRST image I sent — not the newer one.", imgs: [] },
];

for (const [i, t] of turns.entries()) {
  const productImages = t.imgs.map((k) => ({ url: urlById[IMG[k].assetId], imageName: IMG[k].imageName, assetId: IMG[k].assetId }));
  const started = Date.now();
  const raw = await send({
    content: t.say,
    mentions: { assets: t.imgs.map((k) => IMG[k].assetId), products: [] },
    ...(productImages.length ? { productImages } : {}),
  });
  console.log(`\n--- turn ${i + 1} (${Math.round((Date.now() - started) / 1000)}s) attached=[${t.imgs.map((k) => IMG[k].imageName).join(", ")}]`);
  console.log(text(raw).slice(0, 900) || "(no text)");
}
