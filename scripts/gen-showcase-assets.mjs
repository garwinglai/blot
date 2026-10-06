// One-off: every generated asset the landing showcase needs.
//
// The competitor ad and the seller's own product photo made here are the two
// inputs scripts/landing-ads builds the canvas ads from, so the canvas shows a
// real chain rather than unrelated pictures.
// Run: npx vite-node --config vitest.config.js scripts/gen-showcase-assets.mjs [--faces]
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { generateImage } from "@/services/fal/generateImage";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();
const save = async (url, rel) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  fs.writeFileSync(abs, Buffer.from(await (await fetch(url)).arrayBuffer()));
  console.log("  saved", rel);
};

// ⚠️ FACES GET RESIZED, ADS DO NOT. Fal returns 1024px and a face renders in a
// 24px circle, so saving one raw is ~1.4MB of landing page for a thumbnail — the
// four of them would outweigh every other asset here combined. 256 is still ~10x
// the render size, which covers a 2x display with room to spare, and it is the
// size already on disk. gen-review-faces.mjs does the same thing for its three,
// which is what keeps all seven one weight class as well as one house style.
const FACE_SIZE = 256;
const saveFace = async (url, rel) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = await sharp(raw).resize(FACE_SIZE, FACE_SIZE, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
  fs.writeFileSync(abs, out);
  console.log(`  saved ${rel}  ${(raw.length / 1024).toFixed(0)}KB -> ${(out.length / 1024).toFixed(0)}KB`);
};

// ── Headshots ──────────────────────────────────────────────────────────────
// Deliberately varied in age, gender and background: four operators in a row is
// the community signal, and four versions of the same person is not one.
//
// ⚠️ SNAPSHOTS, NOT STUDIO PORTRAITS. The full reasoning for the house style —
// why "soft window light, plain background, shallow depth of field, 85mm" is
// precisely the look that reads as stock, and why the brief is written as things
// present rather than things forbidden — lives at the top of the FACES block in
// gen-review-faces.mjs, which generates the other three people on this page.
// Read that before editing these; all seven have to look like one set.
const FACES = [
  ["skincare", "A casual phone photo of a woman in her mid thirties with shoulder-length dark hair, warm friendly expression, wearing a plain t-shirt, standing in a home office with a painted wall and a bookshelf edge behind her, ordinary daylight, face large and roughly centred, everything in focus, snapshot taken by a friend."],
  ["coffee", "A casual phone photo of a man in his forties with a short greying beard and glasses, relaxed confident expression, wearing a worn work shirt, standing in a small cafe with a plain wall and a counter edge behind him, ordinary indoor light, face large and roughly centred, everything in focus, snapshot taken by a coworker."],
  ["eyewear", "A casual phone photo of a Black woman in her late twenties with short natural curls, bright open smile, wearing a plain sweatshirt, standing in a small shop with a painted wall behind her, ordinary daylight, face large and roughly centred, everything in focus, snapshot taken by a coworker."],
  ["footwear", "A casual phone photo of an East Asian man in his early thirties with short dark hair, calm approachable expression, wearing a plain t-shirt, standing in a stockroom with a plain wall and a shelf edge behind him, ordinary overhead light, face large and roughly centred, everything in focus, snapshot taken by a coworker."],
];

for (const [key, prompt] of FACES) {
  process.stdout.write(`headshot ${key} ... `);
  const r = await generateImage({ instruction: prompt, aspectRatio: "1:1" });
  if (!r.ok) { console.log("FAILED", r.error); continue; }
  console.log("ok");
  await saveFace(r.url, `public/landing/showcase/faces/${key}.webp`);
}

// ⚠️ `--faces` EXISTS SO A PORTRAIT RETOUCH DOES NOT REBUILD THE ADS. The chain
// below is three chained generations whose whole value is that the "after" is a
// real edit of the "before"; rerunning it produces a different shoe and a
// different competitor ad, so every thumbnail on the page shifts because someone
// wanted a new headshot. Faces are the part that gets iterated, so they get a
// door of their own.
if (process.argv.includes("--faces")) {
  console.log("faces only — skipping the ads chain");
  process.exit(0);
}

// ── The ads chain ──────────────────────────────────────────────────────────
process.stdout.write("competitor ad ... ");
const comp = await generateImage({
  needsText: true,
  aspectRatio: "4:5",
  instruction:
    "A finished Facebook feed ad creative, 4:5 portrait, for a running shoe brand. Top third is a solid deep navy band with bold white sans-serif headline text reading \"BUILT FOR MILE 20.\" on two lines. The middle is a photograph of a bright coral running shoe on wet asphalt at dawn, angled three-quarter view. Two small white pill-shaped badges float over the photo reading \"CARBON PLATE\" and \"7.2 OZ\". At the bottom a wide rounded coral button with white text reading \"SHOP THE RUNNER\". Clean commercial advertising layout, crisp text, high contrast.",
});
if (!comp.ok) throw new Error(comp.error);
console.log("ok");
await save(comp.url, "public/landing/showcase/ads/competitor.webp");

process.stdout.write("seller product photo ... ");
const product = await generateImage({
  aspectRatio: "1:1",
  instruction:
    "A plain product photo taken by a small business owner: a single sage-green and cream trail running shoe, three-quarter view, sitting on a white seamless backdrop, even soft lighting, slightly casual framing, no props, no text, no logos.",
});
if (!product.ok) throw new Error(product.error);
console.log("ok");
await save(product.url, "public/landing/showcase/ads/product.webp");

// The builds made from these two (build-1..6) come from scripts/landing-ads on the v2 path.
console.log("done");
