/**
 * Creative v2: the concept step writes each ad as a whole (the picture, the words on it,
 * its copy and how it is rendered) from one short brief, and the render draws it by kind.
 *
 * ⚠️ THE FLAG DECIDES ONLY THE CONCEPT STEP. Everything after it reads the concept: one
 * that carries `design` takes the v2 road (copy drafts, HTML or photo render), one that
 * does not takes today's. So a campaign started before the flag flips keeps its own road.
 *
 * CREATIVE_V2 is "all", or a comma list of user ids (the dogfood account first).
 */
export function creativeV2On(userId) {
  const raw = String(process.env.CREATIVE_V2 || "").trim();
  if (!raw) return false;
  if (raw === "all") return true;
  return Boolean(userId) && raw.split(",").map((s) => s.trim()).includes(String(userId));
}

/** Whether a concept, ad or box angle was written on the v2 road. Pure. */
export const isV2 = (item) => Boolean(item?.design && typeof item.design === "object" && item.design.picture);
