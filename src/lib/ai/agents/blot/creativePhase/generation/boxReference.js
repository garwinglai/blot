/**
 * The ad a draft box is built from, when the owner gave one to copy (provided_image use "replicate"
 * for exact, "like_this" for a reference), in the shape the v2 road takes (migration item 4).
 */
import { resolveAssetUrls } from "@/services/assets/resolveAssetUrls";
import { readReference } from "@/lib/ads/creative/v2/reference/readReference";

const MODE = { replicate: "exact", like_this: "like" };

/** Whether the box is built from a reference ad. Pure. */
export const isReferenceBox = (box) => Boolean(MODE[box?.provided_image?.use]);

/** @returns {Promise<{ url: string, mode: "exact"|"like" } | null>} */
export async function boxReference(supabase, userId, box) {
  const p = box?.provided_image;
  if (!isReferenceBox(box)) return null;
  const url = p.url || (p.asset_id ? (await resolveAssetUrls(supabase, userId, [p.asset_id]))?.[p.asset_id] : null) || null;
  return url ? { url, mode: MODE[p.use] } : null;
}

/** The reference with its read, for the writer. A failed read still draws from the image. */
export async function readBoxReference(reference, { meter = null } = {}) {
  if (!reference) return null;
  return { ...reference, read: await readReference(reference.url, { meter }) };
}
