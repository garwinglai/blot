/**
 * burnTextPlates — put the words on a rendered clip, after the video model is done.
 *
 * ## Why the text is burned here and not generated
 *
 * Video models do not hold type steady as the shot moves. And a generated frame can hold
 * only ONE line for the whole clip, while text in a real reel changes (hook, proof, ask).
 * That is a timeline, and no prompt gets one out of a single seed frame.
 *
 * Fal's ffmpeg-api has no overlay endpoint (compose rejects an image track with "Multiple
 * video tracks are not supported"), so this runs ffmpeg itself.
 *
 * ## Two constraints
 *
 * 1. The plate must match the frame. The clip is scaled to the delivery frame FIRST and
 *    plates are built to that size, or the text gets clipped. That also lifts a 716x1284
 *    clip to the 1080x1920 Meta asks for.
 *
 * 2. Placement is measured. Each plate samples the pixels it will sit on and takes the
 *    calmest band available.
 */

import { execFile } from "child_process";
import { mkdtemp, writeFile, readFile, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { promisify } from "util";

import { loadCanvas } from "@/services/creative/loadCanvas";
import {
  drawTextPlate, planPlates, measureTextBlock, PLATE_WIDTH, PLATE_HEIGHT, safeBand,
} from "./textPlate";

const run = promisify(execFile);

/** ffmpeg is a native binary; treat it like sharp and canvas — lazily, tolerant of absence. */
async function loadFfmpeg() {
  try {
    const mod = await import("ffmpeg-static");
    return mod.default ?? mod;
  } catch (err) {
    console.error("[ffmpeg] binary unavailable, text plates are disabled:", err?.message);
    return null;
  }
}

/**
 * Sample a horizontal band of a frame and report how bright and how busy it is.
 *
 * `variance` is what decides readability: a band can be mid-grey on average and still be
 * unreadable if it is half dark stripe and half light stripe. Mean alone calls that band fine.
 */
function measureBand(ctx, x, y, w, h) {
  const { data } = ctx.getImageData(x, y, w, h);
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  // Every 4th pixel in each direction: enough signal, a 16th of the work.
  for (let i = 0; i < data.length; i += 16) {
    const lum = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
    sum += lum;
    sumSq += lum * lum;
    n += 1;
  }
  if (!n) return { mean: 128, variance: 0 };
  const mean = sum / n;
  return { mean, variance: Math.max(0, sumSq / n - mean * mean) };
}

/**
 * Find the calmest place in the safe area for a block of text this tall.
 *
 * Scans the whole safe area in overlapping strips and takes the minimum-variance one. Comparing
 * only the top and bottom thirds fails when both are busy. Variance rather than brightness, for
 * the reason in measureBand.
 *
 * @returns {{topY: number, dark: boolean, scrim: boolean, variance: number}}
 *   topY — where the text block starts. scrim — true when even the best strip is busy enough
 *   that type alone will not hold, and the caller should lay a soft wash behind it.
 */
export function choosePlacement(ctx, width = PLATE_WIDTH, height = PLATE_HEIGHT, blockHeight = null) {
  const band = safeBand(width, height);
  const h = Math.min(band.height, blockHeight || Math.round(band.height / 3));
  // Overlapping strips: a step of half the block height finds a gap the thirds would miss.
  const step = Math.max(24, Math.round(h / 2));
  let best = null;
  for (let y = band.y; y + h <= band.y + band.height; y += step) {
    const m = measureBand(ctx, band.x, y, band.width, h);
    if (!best || m.variance < best.variance) best = { ...m, topY: y };
  }
  if (!best) {
    const m = measureBand(ctx, band.x, band.y, band.width, h);
    best = { ...m, topY: band.y };
  }
  // ⚠️ Thresholds from the real frames: the flat laundry-room wall measured a variance in the
  // low hundreds, the striped pad in the thousands. A scrim is cheap and a wash of dark behind
  // white type reads as deliberate; unreadable type reads as broken.
  return {
    topY: best.topY,
    dark: best.mean < 110,
    scrim: best.variance > 900,
    variance: Math.round(best.variance),
  };
}

/** Probe a clip's real dimensions and duration. */
export async function probeClip(ffmpegPath, file) {
  // ⚠️ ffprobe is a SEPARATE binary and ffmpeg-static does not ship it, so the metadata
  // comes from ffmpeg's own stderr banner rather than from clean JSON.
  try {
    await run(ffmpegPath, ["-hide_banner", "-i", file]);
    return null;
  } catch (err) {
    const text = String(err?.stderr || "");
    const dims = /,\s(\d{2,5})x(\d{2,5})[\s,]/.exec(text);
    const dur = /Duration:\s(\d+):(\d+):(\d+\.?\d*)/.exec(text);
    if (!dims) return null;
    return {
      width: Number(dims[1]),
      height: Number(dims[2]),
      durationSec: dur ? Number(dur[1]) * 3600 + Number(dur[2]) * 60 + Number(dur[3]) : null,
    };
  }
}

/**
 * Burn a sequence of lines onto a clip.
 *
 * @param {Object} args
 * @param {string} args.videoUrl — the rendered clip.
 * @param {string[]} args.lines — hook, proof, ask. Shown in order, each for its reading time.
 * @param {string} [args.color] — brand accent for light backgrounds.
 * @param {number} [args.width] @param {number} [args.height] — delivery frame.
 * @returns {Promise<{ok: true, buffer: Buffer, plates: Array, tight: boolean}
 *                 |{ok: false, error: string, reason?: string}>}
 */
export async function burnTextPlates({
  videoUrl,
  lines,
  color = "#111111",
  width = PLATE_WIDTH,
  height = PLATE_HEIGHT,
}) {
  const texts = (Array.isArray(lines) ? lines : []).filter((l) => String(l || "").trim());
  if (!videoUrl) return { ok: false, error: "No clip to put text on." };
  if (texts.length === 0) return { ok: false, error: "No lines to burn.", reason: "no_lines" };

  const ffmpegPath = await loadFfmpeg();
  const canvasMod = await loadCanvas();
  // ⚠️ DEGRADE, never fail the ad. The clip is already rendered and already paid for; a
  // missing binary must cost the words, not the video.
  if (!ffmpegPath || !canvasMod) {
    return { ok: false, error: "Text overlay unavailable here.", reason: "tooling_unavailable" };
  }

  const dir = await mkdtemp(join(tmpdir(), "plates-"));
  try {
    const src = join(dir, "in.mp4");
    const res = await fetch(videoUrl);
    if (!res.ok) return { ok: false, error: `Couldn't fetch the clip (${res.status}).` };
    await writeFile(src, Buffer.from(await res.arrayBuffer()));

    const meta = await probeClip(ffmpegPath, src);
    const clipSec = meta?.durationSec || 5;
    const { plates, tight } = planPlates(texts, clipSec);
    if (plates.length === 0) return { ok: false, error: "No lines to burn.", reason: "no_lines" };

    // Sample the MIDDLE of each plate's own window: placement is judged against the frame
    // the words will actually appear over, not against a single representative frame.
    // ⚠️ One treatment for the whole clip, decided before anything is drawn. Placement is per
    // plate because the subject moves, but colour is a brand decision, and type that changes
    // colour mid-clip reads as sloppy. If any plate needs white on a wash, they all get it.
    const placements = [];
    for (let i = 0; i < plates.length; i++) {
      const at = (plates[i].startSec + plates[i].endSec) / 2;
      const still = join(dir, `probe${i}.png`);
      await run(ffmpegPath, ["-y", "-loglevel", "error", "-ss", String(at), "-i", src,
        "-frames:v", "1", "-vf", `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`,
        still]);
      const img = await canvasMod.loadImage(still);
      const c = canvasMod.createCanvas(width, height);
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      const block = await measureTextBlock({ text: plates[i].text, width, height });
      placements.push(choosePlacement(ctx, width, height, block));
    }
    const needsHelp = placements.some((p) => p.dark || p.scrim);

    const files = [];
    for (let i = 0; i < plates.length; i++) {
      const { topY, dark, scrim, variance } = placements[i];
      const png = await drawTextPlate({
        text: plates[i].text,
        // Brand accent on flat light footage, which is what the owner liked; white over a
        // soft wash the moment ANY plate in this clip needs it.
        color: needsHelp ? "#FFFFFF" : color,
        topY,
        scrim: needsHelp,
        width,
        height,
      });
      const f = join(dir, `p${i}.png`);
      await writeFile(f, png);
      files.push(f);
      plates[i].topY = topY;
      plates[i].dark = dark;
      plates[i].scrim = needsHelp;
      plates[i].variance = variance;
    }

    // Scale to the delivery frame FIRST so plate geometry and video geometry agree, then
    // chain one time-gated overlay per plate.
    const chain = [
      `[0:v]scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}[base]`,
      ...plates.map((p, i) => {
        const prev = i === 0 ? "[base]" : `[v${i}]`;
        const label = i === plates.length - 1 ? "[out]" : `[v${i + 1}]`;
        return `${prev}[${i + 1}:v]overlay=0:0:enable='between(t,${p.startSec},${p.endSec})'${label}`;
      }),
    ].join(";");

    const out = join(dir, "out.mp4");
    await run(ffmpegPath, [
      "-y", "-loglevel", "error", "-i", src,
      ...files.flatMap((f) => ["-i", f]),
      "-filter_complex", chain, "-map", "[out]",
      // Copy audio when the clip has some; -map 0:a? tolerates a silent clip.
      "-map", "0:a?", "-c:a", "copy",
      "-c:v", "libx264", "-pix_fmt", "yuv420p", "-preset", "veryfast", "-crf", "20",
      "-movflags", "+faststart",
      out,
    ], { maxBuffer: 1 << 24 });

    return { ok: true, buffer: await readFile(out), plates, tight };
  } catch (err) {
    return { ok: false, error: "Couldn't put the text on the clip.", reason: err?.message };
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
