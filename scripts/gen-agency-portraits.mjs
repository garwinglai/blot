// One-off: the tall imagery the AgencyLevel band needs at real resolution.
//
// ⚠️ THE BRAND KIT PHOTO WAS BEING UPSCALED, WHICH IS WHY IT LOOKED SOFT. Its
// source was pack-lifestyle at 400x300 (4:3, landscape) and the card renders it
// in a 168x330 stretch column — object-cover has to scale 300px of source height
// up to 330 and then crop the width away, so the reader sees an ENLARGED middle
// third of an already small picture. A landscape source can never fill a portrait
// column sharply. This generates a portrait one.
//
// ⚠️ 2x THE LARGEST RENDER, NOT 1x. The column is 168 wide at md and the tallest
// reserve is ~330, so 480x854 covers a retina screen with room. The old files
// were sized for the thumbnails these used to be.
//
// ⚠️ ONE GENERATION, TWO CROPS, FOR THE FORMAT CARD. "Meta moved reach to Reels
// so your ad got rebuilt vertical" is only believable if both frames are visibly
// the SAME photograph. Cropping one source 1:1 and 9:16 guarantees that; two
// separate generations would produce two different shoots and quietly break the
// argument the card is making.
//
// Run: npx vite-node --config vitest.config.js scripts/gen-agency-portraits.mjs
import "dotenv/config";
import dotenv from "dotenv";
import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { generateImage } from "@/services/fal/generateImage";

dotenv.config({ path: ".env.local", override: true });

const ROOT = process.cwd();
const write = async (buf, rel, w, h) => {
  const abs = path.join(ROOT, rel);
  fs.mkdirSync(path.dirname(abs), { recursive: true });
  const out = await sharp(buf).resize(w, h, { fit: "cover" }).webp({ quality: 82 }).toBuffer();
  fs.writeFileSync(abs, out);
  console.log(`  ${rel}  ${w}x${h}  ${(out.length / 1024).toFixed(0)}KB`);
};
const fetchBuf = async (url) => Buffer.from(await (await fetch(url)).arrayBuffer());

const BRAND =
  "sage green and charcoal hiking daypack, outdoor apparel brand, natural muted colours, no text, no words, no logos, no watermarks";

// 1. The brand kit column: a portrait brand photograph.
process.stdout.write("brand-portrait ... ");
{
  const r = await generateImage({
    instruction: `Vertical lifestyle photograph, portrait orientation: a hiker standing on a forest trail wearing the ${BRAND}, seen from behind, tall pines and soft morning light, full length of the frame, shallow depth of field, no visible face.`,
    aspectRatio: "9:16",
  });
  if (!r.ok) console.log("FAILED", r.error);
  else { console.log("ok"); await write(await fetchBuf(r.url), "public/landing/agency/brand-portrait.webp", 480, 854); }
}

// 2. One ad, two shapes — same photograph, cropped square and cropped vertical.
process.stdout.write("ad-format ... ");
{
  const r = await generateImage({
    instruction: `Vertical advertising photograph, portrait orientation: the ${BRAND} worn by a hiker crossing an open mountain ridge at golden hour, subject centred with generous space above and below, wide sky, cinematic warm light, no visible face.`,
    aspectRatio: "9:16",
  });
  if (!r.ok) console.log("FAILED", r.error);
  else {
    console.log("ok");
    const buf = await fetchBuf(r.url);
    await write(buf, "public/landing/agency/format-vertical.webp", 460, 818);
    await write(buf, "public/landing/agency/format-square.webp", 460, 460);
  }
}
