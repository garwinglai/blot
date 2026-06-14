import { runFalOp, extractImageUrl } from "./run";

/**
 * Smart Select one object via SAM2 from a single click point. Returns a mask
 * image URL (white = the clicked object, black = everything else) used both as
 * the on-canvas apricot selection overlay AND directly as the inpaint mask —
 * its polarity already matches flux fill (white = regenerate).
 *
 * @param {Object} args
 * @param {string} args.imageUrl — image being edited (fetchable by Fal)
 * @param {{x:number,y:number}} args.point — click in IMAGE pixel coordinates
 * @param {Object} [args.meter] — credit metering: { userId, supabase, action }
 * @param {number} [args.timeoutMs]
 * @returns {Promise<{ok:true,maskUrl:string}|{ok:false,error:string,suggestion:string}>}
 */
export async function segmentObject({ imageUrl, point, meter, timeoutMs }) {
  if (!imageUrl || !point) {
    return { ok: false, error: "Nothing to select.", suggestion: "Click an object on the image." };
  }

  const result = await runFalOp({
    op: "segment",
    input: {
      image_url: imageUrl,
      prompts: [{ x: Math.round(point.x), y: Math.round(point.y), label: 1 }],
    },
    meter,
    timeoutMs,
  });
  if (!result.ok) return result;

  const url = extractImageUrl(result.data);
  if (!url) {
    return { ok: false, error: "Couldn't isolate that object.", suggestion: "Click nearer its center, or use the Brush." };
  }
  return { ok: true, maskUrl: url };
}
