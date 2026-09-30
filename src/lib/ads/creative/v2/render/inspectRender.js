/**
 * Measurements on a rendered ad that the DOM cannot make: what the pixels actually show.
 *
 * ⚠️ MEASURED, NOT JUDGED. Both faults came from the 2026-09-30 dogfood: a white logo on a white
 * ground (placed, sized, invisible) and 4:5 layouts whose bottom third held nothing. Whether a
 * region is flat is a number, so no vision model is asked.
 */
import sharp from "sharp";

/** A region whose every channel varies less than this is one flat color. */
const FLAT = 4;
/** A logo box that varies less than this has vanished into its ground. */
const LOGO_FLAT = 16;
/** The share of the frame an empty top or bottom band may take before it is a fault. */
const EMPTY_BAND = 0.3;

async function spread(png, box) {
  // ⚠️ Crop to a buffer first: stats() reads the whole input, whatever extract() precedes it.
  const region = await sharp(png).extract(box).png().toBuffer();
  const { channels } = await sharp(region).stats();
  return Math.max(...channels.slice(0, 3).map((c) => c.stdev));
}

/** @returns {Promise<string[]>} faults, worded for the layout writer */
export async function inspectRender(png, { width, height, logoRect = null }) {
  const faults = [];
  const band = Math.round(height * EMPTY_BAND);
  if (await spread(png, { left: 0, top: height - band, width, height: band }) < FLAT) {
    faults.push(`the bottom ${Math.round(EMPTY_BAND * 100)}% of the frame is empty; compose the whole frame`);
  }
  if (await spread(png, { left: 0, top: 0, width, height: band }) < FLAT) {
    faults.push(`the top ${Math.round(EMPTY_BAND * 100)}% of the frame is empty; compose the whole frame`);
  }
  if (logoRect) {
    const left = Math.max(0, Math.floor(logoRect.x));
    const top = Math.max(0, Math.floor(logoRect.y));
    const box = { left, top, width: Math.min(width - left, Math.ceil(logoRect.width)), height: Math.min(height - top, Math.ceil(logoRect.height)) };
    if (box.width > 2 && box.height > 2 && await spread(png, box) < LOGO_FLAT) {
      faults.push("the logo is nearly invisible against what is behind it; put it on a ground with strong contrast");
    }
  }
  return faults;
}

/** Light, dark or mid: how the logo reads, from its visible pixels. Null when it cannot be read. */
export async function logoTone(logoUrl) {
  try {
    const buf = Buffer.from(await (await fetch(logoUrl)).arrayBuffer());
    const { data, info } = await sharp(buf).ensureAlpha().resize(64, 64, { fit: "inside" }).raw().toBuffer({ resolveWithObject: true });
    let sum = 0;
    let n = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      if (data[i + 3] < 128) continue;
      sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      n += 1;
    }
    if (!n) return null;
    const lum = sum / n;
    return lum > 180 ? "light" : lum < 80 ? "dark" : "mid";
  } catch {
    return null;
  }
}
