// One-off: two more ad variants for the Creative Strategist canvas, so the
// artboard can show a 2x2 set instead of a single build.
//
// ⚠️ EDIT, NOT GENERATE, AND THE REFERENCE IMAGES ARE WHY. build-1 and build-2
// were made by editImage from the competitor ad plus the customer's product
// photo (gen-showcase-assets.mjs), which is what keeps the shoe, the palette and
// the "BUILT FOR MILE 20." headline identical across them. A fresh
// text-to-image call would produce a fourth different shoe, and the scene's
// whole claim is that these are one product rebuilt four ways.
//
// ⚠️ THE LOCAL FILES GO UP AS DATA URIS. Fal needs to fetch the references and
// cannot reach localhost, and re-running gen-showcase-assets would regenerate
// the competitor and product shots the existing builds were derived from.
//
// Run: npx vite-node --config vitest.config.js scripts/gen-canvas-variants.mjs
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { editImage } from "@/services/fal/editImage";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();
const ADS = "public/landing/showcase/ads";

const dataUri = (rel) => {
  const buf = fs.readFileSync(path.join(ROOT, rel));
  return `data:image/webp;base64,${buf.toString("base64")}`;
};

const save = async (url, rel) => {
  const abs = path.join(ROOT, rel);
  const raw = Buffer.from(await (await fetch(url)).arrayBuffer());
  const out = await sharp(raw).resize(760, 943, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
  fs.writeFileSync(abs, out);
  console.log(`  ${rel}  ${(out.length / 1024).toFixed(0)}KB`);
};

const BASE =
  "Rebuild the advertisement in the first image using the shoe from the second image. Keep the deep forest green and warm cream colour scheme, the sage-green and cream trail shoe faithful to the second image, the two-line bold headline \"BUILT FOR MILE 20.\", small pill badges reading \"TRAIL GRIP\" and \"8.1 OZ\", and a wide rounded button reading \"SHOP THE TRAIL\".";

const VARIANTS = [
  ["build-3.webp", " Change the composition: put the headline band at the BOTTOM of the frame and the shoe photographed from a low three-quarter angle on a wet forest trail at dusk above it."],
  ["build-4.webp", " Change the composition: the shoe fills the frame shot from directly overhead on wet dark stone, with the headline overlaid in the upper left and the button floating at the lower edge."],
];

const refs = [dataUri(`${ADS}/competitor.webp`), dataUri(`${ADS}/product.webp`)];

for (const [file, extra] of VARIANTS) {
  process.stdout.write(`${file} ... `);
  const r = await editImage({
    imageUrls: refs,
    instruction: BASE + extra,
    needsText: true,
    aspectRatio: "4:5",
  });
  if (!r.ok) { console.log("FAILED", r.error); continue; }
  console.log("ok");
  await save(r.url, `${ADS}/${file}`);
}
