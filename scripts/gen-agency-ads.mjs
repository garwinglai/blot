// One-off: the ad creative the "What you can expect from Blot" band shows off.
//
// ⚠️ ONE BRAND ACROSS THE WHOLE BAND. Every card in AgencyLevel is Ridgeline
// Supply — the pack, the $128, the $40 margin, the trail photo. Borrowing the
// coffee or sofa ads from /landing/create would put four different businesses in
// one panel and break the only thing holding the four cards together.
//
// ⚠️ NO TEXT IN THE PROMPTS. These render at ~90px in a grid of eight. Image
// models produce garbled small type, and garbled type in the card arguing Blot
// makes your ads is the worst possible flaw. Any words belong in DOM on top.
//
// Run: npx vite-node --config vitest.config.js scripts/gen-agency-ads.mjs
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { generateImage } from "@/services/fal/generateImage";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();
const save = async (url, rel, w, h) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = await sharp(raw).resize(w, h, { fit: "cover" }).webp({ quality: 80 }).toBuffer();
  fs.writeFileSync(abs, out);
  console.log(`  ${rel}  ${(raw.length / 1024).toFixed(0)}KB -> ${(out.length / 1024).toFixed(0)}KB`);
};

const BRAND =
  "sage green and charcoal hiking daypack, outdoor apparel brand, natural muted colour palette, no text, no words, no logos, no watermarks";

// ⚠️ THREE, DOWN FROM SIX. The card these feed showed a six-tile wall at one
// point; it is a three-row funnel table now, and ad-1, ad-2 and ad-4 were
// deleted rather than left in public/ as files nothing loads. If a future card
// wants the mossy-rock, flat-lay or strap-detail shots back, their prompts are
// in this file's history.
const SHOTS = [
  ["ad-3", `Advertising photograph: a hiker seen from behind wearing the ${BRAND}, walking a ridge trail at golden hour, wide landscape behind.`],
  ["ad-5", `Advertising photograph: the ${BRAND} propped against a tent at a campsite at dusk, warm lantern glow, mountains behind.`],
  ["ad-6", `Advertising photograph: the ${BRAND} on a clean warm-white studio backdrop beside folded shell jacket, bright catalogue lighting.`],
];

for (const [name, prompt] of SHOTS) {
  process.stdout.write(`${name} ... `);
  const r = await generateImage({ instruction: prompt, aspectRatio: "1:1" });
  if (!r.ok) { console.log("FAILED", r.error); continue; }
  console.log("ok");
  await save(r.url, `public/landing/agency/${name}.webp`, 320, 320);
}
