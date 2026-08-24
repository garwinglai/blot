/**
 * One-off: render the PWA home-screen icons from the logo SVG.
 *
 * Rendered from public/logo/primary.svg rather than resized from the 400px PNG,
 * so the 512 is crisp instead of upscaled.
 *
 * Three files, because Android needs two shapes:
 *   icon-192 / icon-512   purpose "any"      — drawn as-is
 *   icon-maskable-512     purpose "maskable" — Android crops adaptive icons to a
 *     circle/squircle and only the inner ~80% survives, so the mark is inset to
 *     60% on a paper-coloured field. Without this the launcher slices the logo.
 *
 * And a fourth, for notifications specifically:
 *   badge-96              ⚠️ MUST STAY TRANSPARENT. Android renders the small
 *     notification icon as a SILHOUETTE: it discards colour entirely and fills
 *     every opaque pixel white, keeping only the alpha channel. Hand it any of
 *     the icons above — all flattened onto paper — and every pixel is opaque, so
 *     the status bar shows a solid white square. Never .flatten() this one.
 *
 * Run: node scripts/gen-pwa-icons.mjs
 */
import sharp from "sharp";
import { readFileSync } from "node:fs";

const SVG = readFileSync("public/logo/primary.svg");
const PAPER = "#faf8f5"; // --color-paper

for (const size of [192, 512]) {
  await sharp(SVG, { density: 400 })
    .resize(size, size, { fit: "contain", background: PAPER })
    .flatten({ background: PAPER })
    .png()
    .toFile(`public/pwa/icon-${size}.png`);
}

// Maskable: 60% mark centred on a full-bleed paper field.
const inner = Math.round(512 * 0.6);
const mark = await sharp(SVG, { density: 400 })
  .resize(inner, inner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();

await sharp({
  create: { width: 512, height: 512, channels: 4, background: PAPER },
})
  .composite([{ input: mark, gravity: "center" }])
  .png()
  .toFile("public/pwa/icon-maskable-512.png");

// Notification badge: silhouette source. Transparent field, mark inset to 80%
// so Android's own padding doesn't clip it at 24dp in the status bar. Colour is
// irrelevant here — only the alpha channel survives the mask.
const badgeInner = Math.round(96 * 0.8);
const badgeMark = await sharp(SVG, { density: 400 })
  .resize(badgeInner, badgeInner, { fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } })
  .png()
  .toBuffer();

await sharp({
  create: { width: 96, height: 96, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } },
})
  .composite([{ input: badgeMark, gravity: "center" }])
  .png()
  .toFile("public/pwa/badge-96.png");

console.log("wrote public/pwa/icon-{192,512}.png + icon-maskable-512.png + badge-96.png");
