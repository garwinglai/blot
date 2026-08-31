// One-off: imagery for the "What you can expect from Blot" band.
//
// ⚠️ THE PHOTO IS GENERATED, THE PAGE AROUND IT IS NOT. The obvious approach is
// to ask for "a screenshot of a mobile product page" and get one picture. Image
// models cannot render small UI text reliably, so that lands as a phone full of
// garbled letters in the one card whose argument is that Blot READS pages. So
// only the product shot comes from Fal; the browser chrome, the price, the
// button and the review row are real DOM in AuditVisual, which also keeps them
// legible at 110px and correct in both themes.
//
// Run: npx vite-node --config vitest.config.js scripts/gen-agency-visuals.mjs
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { generateImage } from "@/services/fal/generateImage";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();
// 2x the largest render (the hero sits ~150px wide inside the phone frame), then
// webp. Same discipline as the review headshots: Fal returns ~1.5MB and this
// page should not carry that for a thumbnail.
const save = async (url, rel, w, h) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = await sharp(raw).resize(w, h, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
  fs.writeFileSync(abs, out);
  console.log(`  saved ${rel}  ${(raw.length / 1024).toFixed(0)}KB -> ${(out.length / 1024).toFixed(0)}KB`);
};

const SHOTS = [
  {
    file: "public/landing/agency/pack-hero.webp",
    w: 400, h: 400, ratio: "1:1",
    prompt:
      "A clean ecommerce product photograph of a sage green and charcoal hiking daypack, three-quarter front view, standing upright on a plain warm-white seamless backdrop, soft even studio lighting, subtle contact shadow, no props, no text, no logos, sharp focus, catalogue style.",
  },
  {
    file: "public/landing/agency/pack-lifestyle.webp",
    w: 400, h: 300, ratio: "4:3",
    prompt:
      "A lifestyle photograph of a sage green hiking daypack worn by a person walking on a forest trail in morning light, shot from behind at waist height, shallow depth of field, natural colours, no text, no logos, no visible face.",
  },
];

for (const { file, prompt, ratio, w, h } of SHOTS) {
  process.stdout.write(`${path.basename(file)} ... `);
  const r = await generateImage({ instruction: prompt, aspectRatio: ratio });
  if (!r.ok) { console.log("FAILED", r.error); continue; }
  console.log("ok");
  await save(r.url, file, w, h);
}
