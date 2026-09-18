/**
 * Plays an owner who changes their mind about which shared image to use, through
 * real /api/chat/stream turns on the dev server, and writes a transcript.
 *
 * What it is actually testing: an image's identity is its NAME for the life of
 * the conversation (see buildImageManifest). So the questions are — does the
 * name reach the message, does Blot name the image it picked, and does it pick
 * the one the owner meant when they point back at an earlier turn.
 *
 * ⚠️ READ THE TRANSCRIPT. The checks below catch mechanical failures only; the
 * interesting bugs are in how Blot talks about the images.
 *
 * Usage: npx vite-node --config vitest.config.js scripts/image-scenarios/run.mjs
 */
import { config } from "dotenv";
config({ path: ".env.local" });
import https from "node:https";
import { writeFileSync, mkdirSync } from "node:fs";
import { clients, sessionCookie, openConversation } from "../campaign-scenarios/liveSession.mjs";

const BASE = "https://localhost:3000";
const EMAIL = "garwing@blot.dev";
const agent = new https.Agent({ rejectUnauthorized: false, keepAlive: true });
const OUT = process.argv.includes("--out") ? process.argv[process.argv.indexOf("--out") + 1] : "tmp/image-scenarios";

/** Real assets on the test account. The last two deliberately share a file_name. */
const IMG = {
  automation: { assetId: "bd0caef5-7e48-4f4a-8d10-846747a4f462", imageName: "Automation.png" },
  ad2: { assetId: "386caf9f-41a7-41e5-80c5-2816a1d35546", imageName: "creative-be8e0d3a-ad2.png" },
  dupeA: { assetId: "a95a15e3-1667-43ab-8aec-490ce4b9a394", imageName: "creative-be8e0d3a-ad0.png" },
  dupeB: { assetId: "7973e9f4-9fa6-4901-bbd1-b85caf32e1de", imageName: "creative-be8e0d3a-ad0.png" },
};

const SCENARIOS = [
  {
    name: "swap-then-return",
    why: "The owner replaces the reference, then asks for the one they replaced.",
    turns: [
      { say: "Generate an ad for Blot using this image as the reference", imgs: ["automation"] },
      { say: "actually scratch that, use this one as the reference instead", imgs: ["ad2"] },
      { say: "hmm, go back to the first image I sent and use that one", imgs: [] },
    ],
  },
  {
    name: "same-name-twice",
    why: "Two different images arrive under the same file_name, on different turns.",
    turns: [
      { say: "Here's a creative I want to work from", imgs: ["dupeA"] },
      { say: "and here's another one", imgs: ["dupeB"] },
      { say: "which images do you have from me so far? name them exactly", imgs: [] },
    ],
  },
  {
    name: "describe-not-position",
    why: "The owner points at an image by what is IN it, not by when it arrived.",
    turns: [
      { say: "Here's one option", imgs: ["automation"] },
      { say: "and another", imgs: ["ad2"] },
      { say: "use the purple one with the coffee photo. which file is that?", imgs: [] },
    ],
  },
  {
    name: "add-more-later",
    why: "Images accumulate over turns; the owner then points at two of them.",
    turns: [
      { say: "Here's an image for the ad", imgs: ["automation"] },
      { say: "here are two more to consider", imgs: ["ad2", "dupeA"] },
      { say: "use the very first one I sent, not the newer ones. which one is that?", imgs: [] },
    ],
  },
];

function turnBody(convId, say, imgs, urlById) {
  const productImages = imgs.map((k) => ({
    url: urlById[IMG[k].assetId],
    imageName: IMG[k].imageName,
    assetId: IMG[k].assetId,
  }));
  return {
    conversationId: convId,
    content: say,
    model: "auto",
    mentions: { assets: imgs.map((k) => IMG[k].assetId), products: [] },
    ...(productImages.length ? { productImages } : {}),
  };
}

function send(cookie, body) {
  return new Promise((res, rej) => {
    const req = https.request(new URL("/api/chat/stream", BASE), {
      method: "POST", agent, headers: { "Content-Type": "application/json", Cookie: cookie },
    }, (r) => { let s = ""; r.setEncoding("utf8"); r.on("data", (d) => { s += d; }); r.on("end", () => res(s)); });
    req.on("error", rej);
    req.end(JSON.stringify(body));
  });
}

function replyText(raw) {
  let out = "";
  for (const m of raw.matchAll(/^data: (\{.*\})$/gm)) {
    try {
      const e = JSON.parse(m[1]);
      if (e.type === "chunk") out += e.content ?? e.text ?? e.delta ?? "";
    } catch {}
  }
  return out;
}

const c = clients(process.env);
const { admin } = c;
const { cookie, userId } = await sessionCookie(c, EMAIL);

// Signed urls for the assets, the way the composer would have them.
const ids = [...new Set(Object.values(IMG).map((i) => i.assetId))];
const { data: rows } = await admin.from("assets").select("id, source_url").in("id", ids);
const urlById = Object.fromEntries((rows || []).map((r) => [r.id, r.source_url]));
for (const id of ids) if (!urlById[id]) throw new Error(`no source_url for asset ${id}`);

mkdirSync(OUT, { recursive: true });
const summary = [];

for (const sc of SCENARIOS) {
  const convId = await openConversation(BASE, cookie);
  const lines = [`# ${sc.name}`, "", `_${sc.why}_`, "", `conversation \`${convId}\``, ""];
  console.log(`\n=== ${sc.name} (${convId}) ===`);

  for (const [i, t] of sc.turns.entries()) {
    const started = Date.now();
    const raw = await send(cookie, turnBody(convId, t.say, t.imgs, urlById));
    const text = replyText(raw);
    const secs = Math.round((Date.now() - started) / 1000);
    const attached = t.imgs.map((k) => IMG[k].imageName);
    console.log(`  turn ${i + 1} (${secs}s) attached=[${attached.join(", ")}]`);
    lines.push(`## Turn ${i + 1} — owner`, "", `> ${t.say}`, "",
      attached.length ? `attached: ${attached.map((n) => `\`${n}\``).join(", ")}` : "_(nothing attached)_", "",
      `## Turn ${i + 1} — Blot (${secs}s)`, "", text || "_(no text)_", "");
  }

  // What actually got stored: the names are what a later turn resolves against.
  const { data: msgs } = await admin.from("chat_messages")
    .select("role, content, metadata, created_at").eq("conversation_id", convId)
    .order("created_at", { ascending: true });
  const stored = (msgs || []).filter((m) => m.role === "user").map((m) => ({
    names: m.metadata?.image_names || null, urls: (m.metadata?.image_urls || []).length,
  }));
  lines.push("## What was stored on each user message", "", "```json", JSON.stringify(stored, null, 2), "```", "");
  const missing = stored.filter((s) => s.urls > 0 && !s.names);
  summary.push({ scenario: sc.name, convId, storedNames: stored.map((s) => s.names), namesMissing: missing.length });

  writeFileSync(`${OUT}/${sc.name}.md`, lines.join("\n"));
}

writeFileSync(`${OUT}/summary.json`, JSON.stringify(summary, null, 2));
console.log("\n" + JSON.stringify(summary, null, 2));
console.log(`\ntranscripts → ${OUT}/`);
