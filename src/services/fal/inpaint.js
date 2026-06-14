import { runFalOp, extractImageUrl } from "./run";

/**
 * Localized AI edit via flux-pro/v1/fill (true inpaint). The mask is white =
 * regenerate, black = keep — only the masked region changes, the rest of the
 * image stays pixel-identical. This is the Canvas studio's "remove/replace this
 * exact spot" engine, fed by the Brush mask or a Smart Select mask.
 *
 * @param {Object} args
 * @param {string} args.imageUrl — source image URL (must be fetchable by Fal)
 * @param {string} args.maskUrl — mask image URL (white = edit area)
 * @param {string} args.prompt — what the masked area should become
 * @param {Object} [args.meter] — credit metering: { userId, supabase, action }
 * @param {number} [args.timeoutMs]
 * @returns {Promise<{ok:true,url:string}|{ok:false,error:string,suggestion:string}>}
 */
export async function inpaintRegion({ imageUrl, maskUrl, prompt, meter, timeoutMs }) {
  if (!imageUrl || !maskUrl) {
    return { ok: false, error: "Nothing selected to edit.", suggestion: "Select an area with Brush or Smart Select first." };
  }
  if (!prompt || !prompt.trim()) {
    return { ok: false, error: "No edit instruction.", suggestion: "Describe what the selected area should become." };
  }

  const result = await runFalOp({
    op: "inpaint",
    input: { image_url: imageUrl, mask_url: maskUrl, prompt: prompt.trim() },
    meter,
    timeoutMs,
  });
  if (!result.ok) return result;

  const url = extractImageUrl(result.data);
  if (!url) {
    return { ok: false, error: "The image service returned no image.", suggestion: "Try again in a moment." };
  }
  return { ok: true, url };
}
