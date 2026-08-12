/**
 * burnTextPlates — put the words on a rendered clip, after the video model is done.
 *
 * ## Why the text is burned here and not generated
 *
 * Researched 2026-08-12: no video model holds type steady. Kling 3.0 manages 1-3 words on
 * a physical object; Veo 3.1 and Seedance shift, blur and distort letterforms as the shot
 * moves. Every tool in this category (Arcads, Creatify, Captions.ai) composites captions
 * after generation for exactly this reason, and we saw the failure ourselves first: a
 * generated frame carried "Machine washable. Just toss it in." with a hand-drawn arrow, and
 * by 3.15s the arrow was gone and the lettering had drifted.
 *
 * ⚠️ But the real argument is CAPABILITY, not crispness. A generated frame can hold ONE
 * line for the whole clip. Text in a real reel CHANGES — hook, then proof, then the ask.
 * That is a timeline, and no prompt gets a timeline out of a single seed frame.
 *
 * Fal has no overlay endpoint at any price (compose, merge-videos, merge-audio-video,
 * extract-frame, metadata, waveform — that is the whole ffmpeg-api surface, and passing an
 * image track to compose fails with "Multiple video tracks are not supported"). So this runs
 * ffmpeg ourselves.
 *
 * ## Two things learned by looking at the output rather than the tests
 *
 * 1. THE PLATE MUST MATCH THE FRAME. The first working overlay clipped its own text
 *    ("Still tossing pa…") because the plate was 1080 wide over a 716-wide clip. Every unit
 *    test passed, because each tested the plate in isolation at its own size. The clip is
 *    now scaled to the delivery frame FIRST and plates are built to match, so the two agree
 *    by construction. That also lifts a 716x1284 clip to the 1080x1920 Meta asks for.
 *
 * 2. PLACEMENT HAS TO BE MEASURED. The next attempt put the closing line across the pad and
 *    the dog, in terracotta on a busy striped background — the one line that was genuinely
 *    hard to read. So each plate now samples the pixels it will actually sit on and takes
 *    the calmest band available.
 */

import { execFile } from "child_process";
import { mkdtemp, writeFile, readFile, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { promisify } from "util";

import { loadCanvas } from "@/services/creative/loadCanvas";
import { drawTextPlate, planPlates, PLATE_WIDTH, PLATE_HEIGHT, safeBand } from "./textPlate";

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
 * unreadable if it is half dark stripe and half light stripe, which is exactly what the pad
 * is. Mean alone would have called that band fine.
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
 * Pick where a plate should sit, by looking at the frame it will sit on.
 *
 * Candidate bands are the top and bottom thirds of the SAFE area (never outside it — Meta's
 * interface covers the top 14% and bottom 35%). The calmest band wins, because flat
 * backgrounds hold text and busy ones do not.
 *
 * @returns {{anchor: "upper"|"lower", dark: boolean}} where to put it, and whether the
 *   background is dark enough to need light type.
 */
export function choosePlacement(ctx, width = PLATE_WIDTH, height = PLATE_HEIGHT) {
  const band = safeBand(width, height);
  const thirdH = Math.floor(band.height / 3);
  const upper = measureBand(ctx, band.x, band.y, band.width, thirdH);
  const lower = measureBand(ctx, band.x, band.y + band.height - thirdH, band.width, thirdH);

  // Busy beats bright as a disqualifier: text on a flat dark wall is readable in white,
  // text over stripes is readable in nothing.
  const pick = upper.variance <= lower.variance ? "upper" : "lower";
  const chosen = pick === "upper" ? upper : lower;
  return { anchor: pick, dark: chosen.mean < 110 };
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
    const files = [];
    for (let i = 0; i < plates.length; i++) {
      const at = (plates[i].startSec + plates[i].endSec) / 2;
      const still = join(dir, `at${i}.png`);
      await run(ffmpegPath, ["-y", "-loglevel", "error", "-ss", String(at), "-i", src,
        "-frames:v", "1", "-vf", `scale=${width}:${height}:force_original_aspect_ratio=increase,crop=${width}:${height}`,
        still]);
      const img = await canvasMod.loadImage(still);
      const c = canvasMod.createCanvas(width, height);
      const ctx = c.getContext("2d");
      ctx.drawImage(img, 0, 0, width, height);
      const { anchor, dark } = choosePlacement(ctx, width, height);

      const png = await drawTextPlate({
        text: plates[i].text,
        color: dark ? "#FFFFFF" : color,
        anchor,
        width,
        height,
      });
      const f = join(dir, `p${i}.png`);
      await writeFile(f, png);
      files.push(f);
      plates[i].anchor = anchor;
      plates[i].dark = dark;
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
