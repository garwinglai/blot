/**
 * renderCreative — THE one path from an approved prompt to a rendered creative.
 *
 * ## Why this exists
 *
 * Eleven call sites used to reach an image model, and seven of them repeated the
 * same twenty lines: build an instruction, start a progress checklist, call Fal,
 * bail on failure, persist, emit a card. The only real differences were which
 * instruction builder ran, which images went in what order, and three strings.
 *
 * That duplication was survivable right up until the moment a USER-APPROVED
 * PROMPT became a precondition for spending their credits (issue #8). A gate
 * written seven times is a gate that drifts, and the copy that drifts is the one
 * that generates without asking. So the gate is enforced HERE, structurally:
 *
 *     renderCreative THROWS if it is not handed an approved prompt.
 *
 * A caller cannot forget to check, because there is nothing to check — the call
 * itself is impossible without the prompt. That is the whole design.
 *
 * ## What is deliberately NOT here
 *
 * The five instruction builders (buildEditInstruction, buildCompositionInstruction,
 * buildReplicationInstruction, buildAdInstruction, artDirectAd) stay separate and
 * stay outside this file. They encode five genuinely different jobs — "change only
 * this one thing" is not a dialect of "write a whole scene" — and collapsing them
 * into one builder is precisely how artDirectAd accumulated a prompt that ordered
 * the model to hide an interface, blur an interface, and show a readable interface
 * all at once. This function takes the STRING they produce. It never writes one.
 *
 * ## The two axes of legitimate variation
 *
 *   intent       which kind of creative this is. Carried for logging and for the
 *                logo policy (see resolveCreativeInputs); it does NOT branch the
 *                render, because by this point the prompt is already written.
 *   destination  where the result goes. "raw" hands the url back for the caller to
 *                bind onto a cohort box; "chat" also persists it and emits the
 *                library card. Those are the only two, and they are real.
 *
 * Text-to-image vs image-to-image is NOT an axis: it falls out of whether any
 * reference images were supplied, exactly as services/fal/models.resolveImageModel
 * already decides it from refCount.
 */

import {
  editImage as runEditImage,
  generateImage as runGenerateImage,
} from "@/services/fal";
import { startImageProgress, clearImageProgress } from "@/lib/ai/agents/blot/imageTools/imageProgress";
import { emitGeneratedImage } from "@/lib/ai/agents/blot/imageTools/emitGeneratedImage";
import { meterFor } from "@/lib/billing/credits";

/** The creative intents. `intent` never branches the render — see the file header. */
export const CREATIVE_INTENTS = ["ad", "scene", "replicate", "compose", "edit"];

/**
 * Intents whose output carries the advertiser's own brand identity, and which
 * therefore want the logo as a reference image. An `edit` is a surgical change to
 * pixels the user already has, and a `compose` places their own subject into their
 * own background — neither is the place to introduce a mark.
 */
export const BRAND_BEARING_INTENTS = new Set(["ad", "scene", "replicate"]);

export class MissingApprovedPromptError extends Error {
  constructor(intent) {
    super(
      `renderCreative received no approved prompt for intent "${intent}". `
      + "Every creative must be approved by the owner before it renders — draft it, "
      + "show it, and pass the approved text. See issue #8.",
    );
    this.name = "MissingApprovedPromptError";
    this.code = "missing_approved_prompt";
  }
}

/**
 * The gate. Exported so callers and tests can assert it without a Fal call.
 *
 * Whitespace counts as absent on purpose: an empty-ish prompt reaching the image
 * model produces a charged, arbitrary picture, which is worse than a thrown error.
 */
export function assertApprovedPrompt(approvedPrompt, intent = "unknown") {
  if (typeof approvedPrompt !== "string" || !approvedPrompt.trim()) {
    throw new MissingApprovedPromptError(intent);
  }
  return approvedPrompt.trim();
}

/**
 * @param {Object} args
 * @param {string} args.intent — one of CREATIVE_INTENTS
 * @param {string} args.approvedPrompt — REQUIRED. The owner-approved text, plus
 *        whatever mechanical tail the drafter appended. Throws if absent.
 * @param {string[]} [args.imageUrls] — ordered references. Empty ⇒ text-to-image.
 * @param {boolean} [args.needsText] — the concept renders words inside the image.
 *        A HARD capability at the model layer, not a preference.
 * @param {string} [args.aspectRatio] — omit to let the model follow the source.
 * @param {string} [args.model] — user-selected image model id, or "auto".
 * @param {Object} [args.destination] — { kind: "raw" } (default) or
 *        { kind: "chat", derivationType, prompt, generationPrompt, sourceImageUrl,
 *          sourceAssetId, creativeContext }
 * @param {Object} args.ctx — runtime ctx (supabase, userId, conversationId, emitSSE)
 * @param {string[]} [args.progressLabels] — chat checklist. Omit for background work.
 * @param {Object} [args.errorCopy] — { error, suggestion } shown when the call fails
 * @param {number} [args.timeoutMs]
 * @param {number} [args.maxRetries]
 * @returns {Promise<{ok: true, url, width, height, model?, note?, entry?}
 *                  |{ok: false, error, suggestion}>}
 */
export async function renderCreative({
  intent,
  approvedPrompt,
  imageUrls = [],
  needsText,
  aspectRatio,
  model,
  destination = { kind: "raw" },
  ctx,
  progressLabels = null,
  errorCopy = null,
  timeoutMs,
  maxRetries,
}) {
  // The gate fires BEFORE progress starts and before any credit is reserved: a
  // caller that forgot the prompt should get a loud error, not a spinner.
  const prompt = assertApprovedPrompt(approvedPrompt, intent);

  const refs = (Array.isArray(imageUrls) ? imageUrls : [imageUrls]).filter(Boolean);
  const progress = progressLabels?.length ? startImageProgress(ctx, progressLabels) : null;

  try {
    // ONE branch, and it is not a creative decision: with references the model
    // edits around real pixels, with none it renders the whole frame. Same
    // metering, same result shape.
    const result = refs.length > 0
      ? await runEditImage({
          imageUrls: refs,
          instruction: prompt,
          model,
          ...(needsText !== undefined ? { needsText } : {}),
          ...(aspectRatio ? { aspectRatio } : {}),
          ...(timeoutMs != null ? { timeoutMs } : {}),
          ...(maxRetries != null ? { maxRetries } : {}),
          meter: meterFor(ctx, "image"),
        })
      : await runGenerateImage({
          instruction: prompt,
          model,
          ...(needsText !== undefined ? { needsText } : {}),
          ...(aspectRatio ? { aspectRatio } : {}),
          ...(timeoutMs != null ? { timeoutMs } : {}),
          ...(maxRetries != null ? { maxRetries } : {}),
          meter: meterFor(ctx, "image"),
        });

    if (!result.ok) {
      progress?.clear();
      // The model's own error is more useful than a generic one, so it wins;
      // errorCopy is the per-intent fallback ("Couldn't replicate that ad").
      return {
        ok: false,
        error: result.error || errorCopy?.error || "Couldn't render that image.",
        suggestion: result.suggestion || errorCopy?.suggestion || "Try again in a moment.",
      };
    }

    if (destination?.kind !== "chat") {
      progress?.finish();
      return result;
    }

    // ⚠️ NO advance() HERE ANY MORE. This used to step onto a second row reading
    // "Saving your image" — a row that named an action the product deliberately does
    // NOT take (emitGeneratedImage says so itself: nothing reaches the assets library
    // until the owner clicks Save to library) and that finished in about a second.
    // Retired with the row: the render's row stays active until the entry exists,
    // which is when the work is actually done.
    const entry = await emitGeneratedImage({
      ctx,
      sourceUrl: result.url,
      derivationType: destination.derivationType,
      prompt: destination.prompt ?? null,
      // The EXACT text the model received, recorded on the asset. Without it a bad
      // creative can only be diagnosed by guessing from the picture.
      generationPrompt: destination.generationPrompt ?? prompt,
      sourceImageUrl: destination.sourceImageUrl ?? null,
      sourceAssetId: destination.sourceAssetId ?? null,
      creativeContext: destination.creativeContext ?? null,
      width: result.width ?? null,
      height: result.height ?? null,
    });
    progress?.finish();
    return { ...result, entry };
  } catch (err) {
    // A thrown gate error is a programming bug and must not be swallowed into a
    // friendly message — it would read as "the image service is down" and hide the
    // fact that an unapproved creative was attempted.
    if (err instanceof MissingApprovedPromptError) {
      progress?.clear();
      throw err;
    }
    clearImageProgress(ctx);
    return {
      ok: false,
      error: errorCopy?.error || "Couldn't render that image.",
      suggestion: errorCopy?.suggestion || err?.message || "Try again in a moment.",
    };
  }
}
