// Contact sheets for reviewing a generated template batch.
//
// ⚠️ THIS EXISTS BECAUSE THE CASTING LAW CANNOT BE ENFORCED IN CODE. casting.mjs
// documents the one failure that matters — any surface that plausibly carries
// printed text comes back with an invented brand, an invented phone number or an
// invented credential — and there is no prompt that prevents it and no assertion
// that detects it. The only gate is a person looking at every frame before it
// ships, and 180 frames opened one at a time is a review nobody finishes.
//
// So: one sheet per industry, 15 tiles, labelled with the template id so a
// suspect can be opened full size and rerolled by name:
//
//   npx vite-node --config vitest.config.js scripts/gen-ad-templates.mjs \
//     --only=<id> --force
//
// Mixed ratios are letterboxed rather than cropped — a 4:5 squeezed into a square
// cell hides exactly the top and bottom bands where headlines and CTAs live,
// which is where the layout failures show up.
//
// Run: npx vite-node --config vitest.config.js scripts/ad-template-sheets.mjs
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { INDUSTRY_BRIEFS } from "./template-briefs/index.mjs";

const ROOT = process.cwd();
const SRC = "public/ad-templates";
const OUT = "tmp/template-sheets";

const COLS = 5;
const CELL_W = 500;
const CELL_H = 625; // 4:5, the taller of the two ratios, so nothing is cropped
const LABEL_H = 26;

const label = (text) => Buffer.from(
  `<svg width="${CELL_W}" height="${LABEL_H}">`
  + `<rect width="100%" height="100%" fill="#1b1b1b"/>`
  + `<text x="8" y="18" font-family="monospace" font-size="15" fill="#f0f0f0">${text}</text>`
  + `</svg>`,
);

fs.mkdirSync(path.join(ROOT, OUT), { recursive: true });

for (const ind of INDUSTRY_BRIEFS) {
  const present = ind.templates.filter((t) => fs.existsSync(path.join(ROOT, SRC, `${t.id}.webp`)));
  if (!present.length) {
    console.log(`${ind.industry} ... nothing generated, skipping`);
    continue;
  }

  const rows = Math.ceil(present.length / COLS);
  const cellH = CELL_H + LABEL_H;
  const composites = [];

  for (const [i, t] of present.entries()) {
    const x = (i % COLS) * CELL_W;
    const y = Math.floor(i / COLS) * cellH;
    const tile = await sharp(path.join(ROOT, SRC, `${t.id}.webp`))
      .resize(CELL_W, CELL_H, { fit: "contain", background: "#1b1b1b" })
      .toBuffer();
    // The id, not the shot name: the id is what --only takes, so a sheet is a
    // worklist rather than a gallery.
    composites.push({ input: label(`${t.id}  ${t.aspect}`), left: x, top: y });
    composites.push({ input: tile, left: x, top: y + LABEL_H });
  }

  const rel = `${OUT}/${ind.industry}.webp`;
  await sharp({
    create: {
      width: COLS * CELL_W, height: rows * cellH,
      channels: 3, background: "#1b1b1b",
    },
  }).composite(composites).webp({ quality: 82 }).toFile(path.join(ROOT, rel));

  console.log(`${ind.industry} ... ${present.length} tiles -> ${rel}`);
}
