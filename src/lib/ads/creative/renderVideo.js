/**
 * renderVideo — THE one path from an approved shot to a rendered clip.
 *
 * ## Why this exists
 *
 * renderCreative closed this exact hole for images (issue #8): a gate written at
 * seven call sites is a gate that drifts, so it is enforced structurally instead —
 * the function throws if it is not handed an approved prompt. Video had no such
 * door. `generateReel` and `referenceToVideo` were reachable directly, with no
 * approval of any kind.
 *
 * That gap costs more than the image one did. A still is roughly $0.04; a clip is
 * $0.56 to $2.00. An unreviewed video is 10-50x the wasted spend of an unreviewed
 * picture, and it takes minutes rather than seconds to find out it was wrong.
 *
 * ## The script is part of what gets approved
 *
 * ⚠️ For a clip with spoken words, `approvedScript` is not optional decoration —
 * it is the ad. A voice saying "this cured my dog's anxiety" is a claim Meta will
 * act on, and it is invisible in a thumbnail, so it cannot be caught by looking at
 * the result. Any caller that renders speech must pass the script the owner read,
 * and the gate refuses a `ugc` intent without one.
 *
 * ⚠️ Owner approval is NOT sufficient on its own here, which is the one place this
 * gate differs from the image one. A generated presenter has never used the product,
 * so scripting them to say "I've had mine for months" is the fake testimonial that
 * 16 CFR 465 prohibits — and the owner saying yes to that line does not make it
 * lawful. So a speaking script must ALSO pass checkPresenterScript: a presenter may
 * present, but may not testify. See lib/ads/creative/presenterScript.js.
 *
 * ## The two axes, mirroring renderCreative
 *
 *   intent       "motion" (animate an approved frame) | "scene" (build around
 *                references) | "ugc" (a person delivering a script). Carried for
 *                logging and for the script requirement; it does NOT branch the
 *                render, because by this point the shot is already written.
 *   destination  "raw" hands the url back for the caller to bind onto a cohort
 *                box; "chat" persists it and emits the library card.
 *
 * Animate-a-frame vs build-a-scene is NOT an axis to decide here: it falls out of
 * whether references were supplied, exactly as renderCreative lets refCount decide
 * edit vs generate.
 */

import { generateReel, referenceToVideo } from "@/services/fal";
import { burnTextPlates } from "./burnTextPlates";
import { startImageProgress, clearImageProgress } from "@/lib/ai/agents/blot/imageTools/imageProgress";
import { meterFor } from "@/lib/billing/credits";
import { measureImageRatio } from "./measureImageRatio";
import { checkPresenterScript, presenterScriptGuidance } from "./presenterScript";

/** The video intents. `intent` never branches the render — see the file header. */
export const VIDEO_INTENTS = ["motion", "scene", "ugc"];

/** Intents whose output speaks, and therefore cannot render without a read script. */
const SPEAKING_INTENTS = new Set(["ugc"]);

export class MissingApprovedShotError extends Error {
  constructor(intent, what = "shot") {
    super(
      `renderVideo(${intent || "unknown"}) was called without an approved ${what}. `
      + "Every clip must be approved by the owner before it renders — draft it, show it, "
      + "and pass the approved text. A clip costs 10-50x a still, so an unreviewed one "
      + "wastes real money. See issue #8.",
    );
    this.name = "MissingApprovedShotError";
    this.code = "missing_approved_shot";
  }
}

/**
 * A generated presenter was scripted to speak as a customer.
 *
 * Separate from MissingApprovedShotError because the fix is different: that one
 * means "nobody read this", this one means "the words have to change". The caller
 * rewrites into spokesperson voice and shows the owner the new line — it is not a
 * dead end, and `guidance` is the sentence to read out.
 */
export class PresenterTestimonyError extends Error {
  constructor(verdict) {
    super(presenterScriptGuidance(verdict));
    this.name = "PresenterTestimonyError";
    this.code = "presenter_testimony";
    this.guidance = presenterScriptGuidance(verdict);
    this.reasons = verdict?.reasons || [];
    this.matched = verdict?.matched || [];
  }
}

/**
 * The gate. Exported so callers and tests can assert it without a Fal call.
 *
 * Whitespace counts as absent for the same reason it does on the image gate: an
 * empty-ish prompt reaching the model produces a charged, arbitrary clip, which is
 * worse than a thrown error.
 */
export function assertApprovedShot({ approvedPrompt, approvedScript, intent = "unknown" }) {
  const prompt = typeof approvedPrompt === "string" ? approvedPrompt.trim() : "";
  if (!prompt) throw new MissingApprovedShotError(intent, "shot");
  // A speaking clip carries a claim in audio, where no thumbnail can show it.
  if (SPEAKING_INTENTS.has(intent)) {
    const script = typeof approvedScript === "string" ? approvedScript.trim() : "";
    if (!script) throw new MissingApprovedShotError(intent, "script");
    // ⚠️ AND the presenter must not be TESTIFYING. A generated person has never used
    // the product, so a first-person claim of using it is the fake testimonial that
    // 16 CFR 465 prohibits — and the owner approving the script does not make it
    // lawful, which is why owner approval alone is not the whole gate here. Checked
    // at the door because a rule that lives anywhere else can be routed around.
    const verdict = checkPresenterScript(script);
    if (!verdict.ok) throw new PresenterTestimonyError(verdict);
  }
  return prompt;
}

/**
 * @param {Object} args
 * @param {string} args.intent — one of VIDEO_INTENTS
 * @param {string} args.approvedPrompt — REQUIRED. The owner-approved shot. Throws if absent.
 * @param {string} [args.approvedScript] — REQUIRED for a speaking intent. The words said aloud.
 * @param {string} [args.imageUrl] — animate THIS frame (no references ⇒ image-to-video).
 * @param {string[]} [args.referenceImageUrls] — tracked references, @Image1 onward.
 * @param {Array<{frontal_image_url: string, reference_image_urls: string[]}>} [args.elements]
 * @param {number} [args.durationSec]
 * @param {string} [args.aspectRatio] — defaults to 9:16 downstream.
 * @param {string} [args.model] — reel model id, image-to-video only.
 * @param {object} [args.meter] — explicit meter; required when there is no ctx.
 * @param {boolean} [args.generateAudio] — false for a silent clip. See the note inline.
 * @param {string[]} [args.lines] — the ad's words, burned on AFTER the model. Hook, then
 *   proof, then the ask. See burnTextPlates for why they are not generated.
 * @param {string} [args.textColor] — brand accent for the plates on light footage.
 * @returns {Promise<{ok: true, url: string, model: string, entry?: object}
 *                  |{ok: false, error: string, suggestion: string}>}
 */
export async function renderVideo({
  intent,
  approvedPrompt,
  approvedScript,
  imageUrl = null,
  referenceImageUrls = [],
  elements = [],
  durationSec,
  aspectRatio,
  model,
  // ⚠️ Threaded, not defaulted. A silent product-motion clip must pass false: Fal
  // runs a content check on the GENERATED AUDIO that false-flags benign product
  // scenes ("Output audio has sensitive content", seen live), so a push-in on a pet
  // bed fails for a soundtrack nobody asked for. Image-to-video only — the
  // reference endpoint has no such parameter.
  generateAudio,
  // ⚠️ Burned on AFTER the model, never asked of it: no video model holds type steady, and
  // a generated frame could only ever carry ONE line for a whole clip. See burnTextPlates.
  lines = [],
  textColor,
  destination = { kind: "raw" },
  ctx,
  // ⚠️ An explicit meter, because build-time callers carry one WITHOUT a ctx.
  // generateProductMotionVideo is handed `meter` and has no ctx at all, so deriving
  // the meter from ctx alone would resolve to undefined — and an undefined meter
  // does not throw, it just means Fal bills us and the user is never charged
  // (see the warning in services/fal/run.js). Explicit wins, ctx is the fallback.
  meter = null,
  progressLabels = null,
  errorCopy = null,
  timeoutMs,
}) {
  // Fires BEFORE progress starts and before any credit is reserved: a caller that
  // forgot the shot should get a loud error, not a five-minute spinner.
  const prompt = assertApprovedShot({ approvedPrompt, approvedScript, intent });

  const refs = (Array.isArray(referenceImageUrls) ? referenceImageUrls : []).filter(Boolean);
  const els = (Array.isArray(elements) ? elements : []).filter((e) => e?.frontal_image_url);
  const hasReferences = refs.length > 0 || els.length > 0;

  if (!hasReferences && !imageUrl) {
    return {
      ok: false,
      error: "Nothing to build the clip from.",
      suggestion: "Pass the approved frame to animate, or the product photo as a reference.",
    };
  }

  const progress = progressLabels?.length ? startImageProgress(ctx, progressLabels) : null;

  try {
    // ONE branch, and it is not a creative decision: with references the model
    // builds a new scene around real pixels, with only a frame it animates that
    // frame. Same metering, same result shape.
    const result = hasReferences
      ? await referenceToVideo({
          imageUrls: refs,
          elements: els,
          prompt,
          durationSec,
          aspectRatio,
          ...(timeoutMs != null ? { timeoutMs } : {}),
          meter: meter || meterFor(ctx, "video"),
        })
      : await generateReel({
          imageUrl,
          prompt,
          durationSec,
          model,
          // The frame decides the shape. aspect_ratio here is the output CANVAS, not
          // a crop, so asking for 9:16 around a square photo would pad it — and the
          // request contradicting the frame is asking for trouble either way. Measured
          // from the frame's own header bytes (same helper the exact-replication path
          // uses); an unmeasurable frame passes nothing rather than guessing.
          //
          // ⚠️ Sending the RIGHT ratio is not what makes a clip look right in the UI.
          // Seedance i2v already followed the source frame — a 2048x2048 photo came
          // back as a 960x960 clip with aspect_ratio 9:16 requested. The black bars
          // that looked like letterboxing were GeneratedVideoCard forcing a 9:16 box
          // around a square clip. Check the mp4's real dimensions before believing a
          // screenshot.
          aspectRatio: aspectRatio || (await measureImageRatio(imageUrl)) || undefined,
          ...(generateAudio !== undefined ? { generateAudio } : {}),
          ...(timeoutMs != null ? { timeoutMs } : {}),
          meter: meter || meterFor(ctx, "video"),
        });

    // ⚠️ HANDED OFF IS NOT AN ERROR, and it must not be dressed up as one. The clip is
    // rendering at Fal and already reserved against the user's credits; this envelope carries
    // the only handle that can collect it. Flattening it into "couldn't render that video"
    // would lose the clip AND keep the charge — the worst of both.
    if (result.handedOff) {
      progress?.clear();
      return {
        ok: false,
        handedOff: true,
        requestId: result.requestId,
        slug: result.slug,
        op: result.op,
        reservedSplit: result.reservedSplit,
        // What the finished clip still needs, so whoever collects it can finish the ad.
        pending: { lines, textColor: textColor || null, durationSec: durationSec || null },
      };
    }
    if (!result.ok) {
      progress?.clear();
      // The model's own error is more useful than a generic one, so it wins.
      return {
        ok: false,
        error: result.error || errorCopy?.error || "Couldn't render that video.",
        suggestion: result.suggestion || errorCopy?.suggestion || "Try again in a moment.",
      };
    }

    // The words go on here, once, for every path — so chat, the campaign build and the
    // refresh all get the same treatment and none of them can forget.
    const withText = await addLines(result, { lines, textColor, progress });

    if (destination?.kind !== "chat") {
      progress?.finish();
      return withText;
    }

    progress?.advance(1);
    // Persisting a video is the caller's job for now: the chat video path saves
    // through the `videos` bucket + finalize flow, not emitGeneratedImage, and
    // pretending otherwise here would write an image row for a clip.
    progress?.finish();
    return { ...withText, needsPersist: true };
  } catch (err) {
    // A thrown gate error is a programming bug and must not be swallowed into a
    // friendly message — it would read as "the video service is down" and hide the
    // fact that an unapproved clip was attempted.
    if (err instanceof MissingApprovedShotError) {
      progress?.clear();
      throw err;
    }
    clearImageProgress(ctx);
    return {
      ok: false,
      error: errorCopy?.error || "Couldn't render that video.",
      suggestion: errorCopy?.suggestion || err?.message || "Try again in a moment.",
    };
  }
}

/**
 * Burn the ad's words onto a rendered clip.
 *
 * ⚠️ DEGRADES, NEVER FAILS. The clip is already rendered and already paid for, so a missing
 * ffmpeg binary or an overlay error costs the WORDS, not the ad. The caller gets the
 * original url back plus `textBurned: false` and a reason, which is honest and shippable —
 * whereas turning a paid clip into an error because a caption failed is not.
 *
 * @returns the render result, with `buffer` + `textBurned` when the burn succeeded.
 */
export async function addLines(result, { lines, textColor, progress } = {}) {
  const texts = (Array.isArray(lines) ? lines : []).filter((l) => String(l || "").trim());
  if (texts.length === 0) return { ...result, textBurned: false, textSkipped: "no_lines" };

  progress?.advance(1);
  const burned = await burnTextPlates({
    videoUrl: result.url,
    lines: texts,
    ...(textColor ? { color: textColor } : {}),
  });
  if (!burned.ok) {
    console.warn("[renderVideo] text overlay failed, shipping the clip without words:", burned.reason || burned.error);
    return { ...result, textBurned: false, textSkipped: burned.reason || "burn_failed" };
  }
  return {
    ...result,
    // The bytes, because the composed clip only exists locally — the caller persists it and
    // the url above is now the WITHOUT-text original.
    buffer: burned.buffer,
    textBurned: true,
    plates: burned.plates,
    textTight: burned.tight,
  };
}
