/**
 * Text plates — the words on a video ad, drawn rather than generated.
 *
 * ## Why the words are not in the video
 *
 * Researched 2026-08-12, and the answer is not a matter of taste: NO video model holds
 * text steady. Kling 3.0 is the best of them and manages 1-3 words on a physical object;
 * Veo 3.1 and Seedance shift, blur and distort type as the shot moves. The head-to-head
 * comparisons' own recommendation is to generate the clip without text and add it in post,
 * and that is what every tool in this category does — Arcads, Creatify and Captions.ai all
 * composite captions and hooks after generation.
 *
 * We saw the failure ourselves before reading any of that: a generated frame carried
 * "Machine washable. Just toss it in." with a hand-drawn arrow, and by 3.15s the arrow was
 * gone and the lettering had drifted.
 *
 * ## The real reason this wins, though, is CAPABILITY
 *
 * ⚠️ A generated frame can only ever hold ONE line for the whole clip. Text in a real reel
 * CHANGES — a hook, then the proof, then the ask. That is a TIMELINE, and no amount of
 * prompt engineering gets a timeline out of a single seed frame. So plates are not the
 * cautious option here, they are the only way to make the thing reels actually do.
 *
 * A plate is therefore a full-frame transparent PNG with a start and an end. Full-frame
 * because the compose endpoint has no x/y — the plate's own geometry IS the positioning.
 *
 * ## Reading time is the constraint that sets the timeline
 *
 * Text that vanishes is fine (it is what real reels do) as long as it can be READ first.
 * At ~200 words/min of comfortable on-screen reading, a 4-word hook needs ~1.2s, and we
 * hold a floor of 1.5s per plate plus a beat to notice it. Plates never overlap.
 */

import { REELS_SAFE_ZONE } from "@/playbooks/videoAdPlaybook";
import { loadCanvas } from "@/services/creative/loadCanvas";

/** Reels/Stories delivery frame. Everything here is computed from this, not hardcoded. */
export const PLATE_WIDTH = 1080;
export const PLATE_HEIGHT = 1920;

/**
 * Comfortable on-screen reading, words per second. Deliberately slower than silent-reading
 * research (~4-5 w/s): a viewer is also watching the picture, and may be half-scrolled.
 */
const WORDS_PER_SECOND = 2.2;
/** No plate is worth showing for less than this, however short the line. */
const MIN_PLATE_SEC = 1.5;
/** Long enough and it stops reading as a caption and starts reading as a slide. */
const MAX_PLATE_SEC = 4.0;

/** How long a line needs to be readable. */
export function readingTimeSec(text) {
  const words = String(text || "").trim().split(/\s+/).filter(Boolean).length;
  if (!words) return 0;
  const needed = words / WORDS_PER_SECOND;
  return Math.min(MAX_PLATE_SEC, Math.max(MIN_PLATE_SEC, Number(needed.toFixed(2))));
}

/**
 * Lay a sequence of lines out over a clip.
 *
 * ⚠️ IT NEVER OVERRUNS THE CLIP, and it never silently drops a line: if the lines need
 * more time than the clip has, every plate is scaled down proportionally and `tight` is
 * set, so the caller can say "that is a lot of words for five seconds" instead of shipping
 * an ad whose CTA never appears. Two plates competing for the last second is worse than
 * both being slightly quick.
 *
 * @param {string[]} lines
 * @param {number} clipSec
 * @returns {{plates: Array<{text: string, startSec: number, endSec: number}>, tight: boolean}}
 */
export function planPlates(lines, clipSec) {
  const texts = (Array.isArray(lines) ? lines : []).map((l) => String(l || "").trim()).filter(Boolean);
  if (texts.length === 0 || !(clipSec > 0)) return { plates: [], tight: false };

  const wanted = texts.map(readingTimeSec);
  const total = wanted.reduce((a, b) => a + b, 0);
  // Leave the last stretch of the clip clear so the final frame is the product, not words.
  const usable = clipSec * 0.92;
  const scale = total > usable ? usable / total : 1;

  let t = 0;
  const plates = texts.map((text, i) => {
    const dur = Number((wanted[i] * scale).toFixed(2));
    const startSec = Number(t.toFixed(2));
    t += dur;
    return { text, startSec, endSec: Number(Math.min(t, clipSec).toFixed(2)) };
  });
  return { plates, tight: scale < 1 };
}

/**
 * The band a plate may draw in: inside the Reels safe zone.
 *
 * Meta's interface covers the top 14% and bottom 35%, so anything outside this is not
 * "subtle", it is hidden behind a like button.
 */
export function safeBand(width = PLATE_WIDTH, height = PLATE_HEIGHT) {
  const x = Math.round(width * REELS_SAFE_ZONE.sides);
  const top = Math.round(height * REELS_SAFE_ZONE.top);
  const bottom = Math.round(height * (1 - REELS_SAFE_ZONE.bottom));
  return { x, y: top, width: width - x * 2, height: bottom - top };
}

/**
 * Wrap text to a width, shrinking the face until it fits the band in at most `maxLines`.
 *
 * Measured with the real font metrics rather than a character-count guess, because a
 * headline that overflows is the one defect a viewer cannot un-see.
 */
function fitLines(ctx, text, band, { maxLines = 3, startPx = 96, minPx = 44, weight = "bold", family = "Helvetica" }) {
  const words = String(text).trim().split(/\s+/);
  for (let size = startPx; size >= minPx; size -= 4) {
    ctx.font = `${weight} ${size}px ${family}`;
    const lines = [];
    let line = "";
    let tooWide = false;
    for (const w of words) {
      const attempt = line ? `${line} ${w}` : w;
      if (ctx.measureText(attempt).width <= band.width) {
        line = attempt;
      } else if (!line) {
        // A single word wider than the band — only a smaller size can save it.
        tooWide = true;
        break;
      } else {
        lines.push(line);
        line = w;
      }
    }
    if (tooWide) continue;
    if (line) lines.push(line);
    const lineHeight = Math.round(size * 1.18);
    if (lines.length <= maxLines && lines.length * lineHeight <= band.height) {
      return { lines, size, lineHeight };
    }
  }
  // Nothing fit: return the smallest attempt rather than nothing, so a plate still renders.
  ctx.font = `${weight} ${minPx}px ${family}`;
  return { lines: [String(text)], size: minPx, lineHeight: Math.round(minPx * 1.18) };
}

/**
 * Draw ONE plate as a transparent PNG.
 *
 * @param {Object} args
 * @param {string} args.text
 * @param {string} [args.color] — brand accent; falls back to a near-black that reads on most footage.
 * @param {number} [args.topY] — where the block starts, chosen by measuring the footage.
 *   ⚠️ Replaces the old "upper"|"lower" anchor, which only ever offered two positions and put
 *   a hook straight across a striped pet pad because both of them were busy.
 * @param {boolean} [args.scrim] — lay a soft wash behind the words. Set when the calmest strip
 *   available is still busy enough that type alone will not hold.
 * @param {number} [args.width]
 * @param {number} [args.height]
 * @returns {Promise<Buffer|null>} PNG bytes, or null if canvas is unavailable here.
 */
export async function drawTextPlate({
  text,
  color = "#111111",
  topY = null,
  scrim = false,
  width = PLATE_WIDTH,
  height = PLATE_HEIGHT,
} = {}) {
  const line = String(text || "").trim();
  if (!line) return null;
  const canvasMod = await loadCanvas();
  if (!canvasMod) return null;

  const canvas = canvasMod.createCanvas(width, height);
  const ctx = canvas.getContext("2d");
  const band = safeBand(width, height);
  const fit = fitLines(ctx, line, band, {});

  const blockHeight = fit.lines.length * fit.lineHeight;
  // Clamped into the safe band whatever the caller asked for: a measured y is still only a
  // suggestion, and text under Meta's own interface is not read, it is hidden.
  const top = topY == null
    ? band.y + Math.round(band.height * 0.18)
    : Math.max(band.y, Math.min(topY, band.y + band.height - blockHeight));

  // ⚠️ A WASH, NOT A BOX. Only drawn when the footage behind is too busy for type alone —
  // live, "biohazard" in terracotta over red-and-white stripes was unreadable. A soft
  // horizontal gradient keeps contrast without adding a hard-edged banner, which is the
  // fastest way to make a reel look like an ad.
  if (scrim) {
    const pad = Math.round(fit.size * 0.5);
    const g = ctx.createLinearGradient(0, top - pad, 0, top + blockHeight + pad);
    g.addColorStop(0, "rgba(0,0,0,0)");
    g.addColorStop(0.5, "rgba(0,0,0,0.55)");
    g.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, top - pad, width, blockHeight + pad * 2);
  }

  // ⚠️ A SHADOW, NOT A BOX. Ad text needs to survive whatever footage is behind it, and a
  // filled panel is the single fastest way to make a reel look like an ad. A soft drop
  // shadow holds contrast over both a bright laundry room and a dark floor without adding
  // a graphic element the eye reads as a banner.
  ctx.shadowColor = "rgba(0,0,0,0.45)";
  ctx.shadowBlur = Math.round(fit.size * 0.28);
  ctx.shadowOffsetY = Math.round(fit.size * 0.06);
  ctx.fillStyle = color;
  ctx.textBaseline = "top";
  ctx.font = `bold ${fit.size}px Helvetica`;

  fit.lines.forEach((l, i) => {
    ctx.fillText(l, band.x, top + i * fit.lineHeight);
  });

  return canvas.toBuffer("image/png");
}

/**
 * How tall this line will be once wrapped and fitted — WITHOUT drawing it.
 *
 * The placement search needs this first: looking for a calm strip the size of an arbitrary
 * third of the safe area finds gaps the text does not fit in, and misses gaps it would.
 */
export async function measureTextBlock({ text, width = PLATE_WIDTH, height = PLATE_HEIGHT } = {}) {
  const line = String(text || "").trim();
  if (!line) return 0;
  const canvasMod = await loadCanvas();
  if (!canvasMod) return Math.round(height / 6);
  const ctx = canvasMod.createCanvas(width, height).getContext("2d");
  const fit = fitLines(ctx, line, safeBand(width, height), {});
  return fit.lines.length * fit.lineHeight;
}
