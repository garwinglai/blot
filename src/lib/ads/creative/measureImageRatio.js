import { readImageSize } from "./readImageSize";

// The only shapes Meta actually delivers. Any ad worth replicating was itself
// built for one of these, so snapping a measurement to the nearest is a
// correction, not a distortion.
const DELIVERABLE = [
  { ratio: "1:1", value: 1 },
  { ratio: "4:5", value: 4 / 5 },
  { ratio: "9:16", value: 9 / 16 },
  { ratio: "16:9", value: 16 / 9 },
];

/**
 * The reference image's own shape, as a ratio the image model accepts.
 *
 * Why this exists: exact replication used to pass NO aspect_ratio, on the
 * theory that the model would follow the source. It mostly does — and then
 * drifts. A square reference came back 1104x960, which Meta then crops, taking
 * a bite out of the very layout exact mode exists to preserve. Measuring the
 * source and asking for that ratio keeps the intent ("the reference's crop IS
 * the layout") while pinning the output to a shape Meta ships whole.
 *
 * @param {string} url
 * @param {{fetchImpl?: Function, timeoutMs?: number}} [opts]
 * @returns {Promise<string|null>} a ratio like "1:1", or null when the image
 *   can't be measured — callers then omit the ratio, i.e. the old behaviour.
 */
export async function measureImageRatio(url, { fetchImpl = fetch, timeoutMs = 6000 } = {}) {
  if (!url || typeof url !== "string") return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    // Ask for the head of the file only. Servers that ignore Range hand back
    // the whole body, which still parses — it just costs more.
    const res = await fetchImpl(url, {
      headers: { Range: "bytes=0-65535" },
      signal: controller.signal,
    });
    if (!res?.ok) return null;
    const size = readImageSize(new Uint8Array(await res.arrayBuffer()));
    return size ? nearestDeliverableRatio(size.width, size.height) : null;
  } catch {
    // A shape we couldn't measure is not a reason to fail the render.
    return null;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Nearest deliverable ratio by log distance, so 2:1 and 1:2 are treated as
 * equally far from square rather than the linear scale favouring landscape.
 */
export function nearestDeliverableRatio(width, height) {
  if (!(width > 0) || !(height > 0)) return null;
  const actual = Math.log(width / height);
  let best = null;
  for (const candidate of DELIVERABLE) {
    const distance = Math.abs(Math.log(candidate.value) - actual);
    if (!best || distance < best.distance) best = { ratio: candidate.ratio, distance };
  }
  return best.ratio;
}
