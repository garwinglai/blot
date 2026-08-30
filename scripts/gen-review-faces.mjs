// One-off: the three headshots beside the testimonials in the "For founders who"
// band.
//
// ⚠️ THESE PEOPLE DO NOT EXIST, AND UNLIKE THE SHOWCASE ROW THEY SIT NEXT TO A
// QUOTE. The four faces in gen-showcase-assets.mjs carry a role and a kind of
// business and no words; these carry an attributed testimonial, one of which
// states a 2.5x ROAS. That is a knowing call by the site's owner, recorded here
// so nobody later assumes these are photographs of customers. Swap in real
// customer photos at the same paths the day there are any and nothing else has
// to change.
//
// Run: npx vite-node --config vitest.config.js scripts/gen-review-faces.mjs
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { generateImage } from "@/services/fal/generateImage";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();

// ⚠️ 256px, NOT THE 1024px FAL RETURNS. These render in a 36px circle, so the
// raw generation is 28x the pixels anyone sees and lands at ~1.4MB each — 4.2MB
// of landing page for three thumbnails. The four showcase faces already on the
// page are 256px and 5-8KB, and this exists so these three match them instead of
// quietly making the page four megabytes heavier. 256 is still ~3.5x the render
// size, which covers a 2x display with room to spare.
const SIZE = 256;
const save = async (url, rel) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = await sharp(raw).resize(SIZE, SIZE, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
  fs.writeFileSync(abs, out);
  console.log(`  saved ${rel}  ${(raw.length / 1024).toFixed(0)}KB -> ${(out.length / 1024).toFixed(0)}KB`);
};

// ⚠️ SEVEN DIFFERENT PEOPLE ON ONE PAGE. Four faces already ship in the showcase
// row — a white woman in her mid thirties, a man in his forties with a greying
// beard and glasses, a Black woman in her late twenties, an East Asian man in
// his early thirties — and these three scroll past in the same session. They are
// varied against that set on purpose, because a page of near-identical headshots
// reads as stock even when each one alone does not.
//
// The house style is copied verbatim from gen-showcase-assets.mjs — natural
// headshot, soft window light, plain background, shallow depth of field, 85mm —
// so all seven read as one set rather than as two batches from two sources.
//
// Each brief also leans toward its own quote: the sun-care founder is outdoors-
// weathered, the skeptic is measured rather than beaming, the agency founder is
// direct. A face that contradicts the words beside it is what makes a testimonial
// card feel assembled.
const FACES = [
  [
    "suncare",
    "A natural professional headshot of a woman in her late twenties with light auburn hair tied back and freckles across her nose, sun-warmed skin, easy unforced smile, soft window light, plain warm-sand background, shallow depth of field, shot on 85mm.",
  ],
  [
    "skeptic",
    "A natural professional headshot of a South Asian man in his mid thirties, clean shaven with short black hair, calm measured expression rather than a broad smile, soft window light, plain slate-grey background, shallow depth of field, shot on 85mm.",
  ],
  [
    "agency",
    "A natural professional headshot of a Latina woman in her early forties with dark hair pulled back, direct confident expression, soft window light, plain deep-taupe background, shallow depth of field, shot on 85mm.",
  ],
];

for (const [key, prompt] of FACES) {
  process.stdout.write(`headshot ${key} ... `);
  const r = await generateImage({ instruction: prompt, aspectRatio: "1:1" });
  if (!r.ok) { console.log("FAILED", r.error); continue; }
  console.log("ok");
  await save(r.url, `public/landing/reviews/${key}.webp`);
}
