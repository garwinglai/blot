// One-off: the extra ad variants for the Creative Strategist canvas, so the
// artboard can show a SET rather than a single build.
//
// ⚠️ SIX NOW, NOT FOUR. build-1 and build-2 come from gen-showcase-assets.mjs;
// this script builds 3 through 6. The canvas grid runs 3 columns by 2 rows on a
// desktop (CanvasPanel.jsx), and at four tiles that grid was a 4:5 block sitting
// in the middle of a 541px stage with a third of the artboard empty on either
// side. Six tiles is what fills it, and "more ads to test" is a better thing for
// the empty space to be saying than nothing.
//
// ⚠️ EDIT, NOT GENERATE, AND THE REFERENCE IMAGES ARE WHY. build-1 and build-2
// were made by editImage from the competitor ad plus the customer's product
// photo (gen-showcase-assets.mjs), which is what keeps the shoe, the palette and
// the "BUILT FOR MILE 20." headline identical across them. A fresh
// text-to-image call would produce a fourth different shoe, and the scene's
// whole claim is that these are one product rebuilt several ways.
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

// ⚠️ EACH ONE MOVES THE HEADLINE AND THE CAMERA, NOT THE BACKGROUND. Six ads
// that differ only in what the shoe is standing on read as one ad with six
// wallpapers, which is the opposite of the claim. Top band, bottom band,
// overlay, side column, corner — a reader scanning the grid should be able to
// see the layouts differ without reading a word.
const VARIANTS = [
  ["build-3.webp", " Change the composition: put the headline band at the BOTTOM of the frame and the shoe photographed from a low three-quarter angle on a wet forest trail at dusk above it."],
  ["build-4.webp", " Change the composition: the shoe fills the frame shot from directly overhead on wet dark stone, with the headline overlaid in the upper left and the button floating at the lower edge."],
  ["build-5.webp", " Change the composition: the shoe sits on a mossy rock on the right two thirds of the frame and the headline stacks down a narrow solid colour column on the LEFT edge, with the badges under it and the button along the bottom."],
  ["build-6.webp", " Change the composition: a close crop of the shoe's sole and tread filling the lower half on wet gravel, the headline in the top left corner over open sky, the badges on the right edge and the button centred at the bottom."],
];

const refs = [dataUri(`${ADS}/competitor.webp`), dataUri(`${ADS}/product.webp`)];

// ⚠️ EXISTING FILES ARE LEFT ALONE UNLESS YOU ASK. Adding a variant to the list
// should cost one generation, not four: these prompts are fixed but the model is
// not, so a blanket rerun quietly replaces the builds already on the page — and
// build-1 and build-2 also appear in the version strip below the artboard, where
// a shoe that no longer matches the grid breaks the "this is one edit session"
// claim. `--force` when you actually want them redrawn.
const force = process.argv.includes("--force");

for (const [file, extra] of VARIANTS) {
  if (!force && fs.existsSync(path.join(ROOT, ADS, file))) {
    console.log(`${file} ... exists, skipping`);
    continue;
  }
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
