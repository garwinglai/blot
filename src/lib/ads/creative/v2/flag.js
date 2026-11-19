/**
 * Creative v2: the concept step writes each ad as a whole (the picture, the words on it,
 * its copy and how it is rendered) from one short brief, and the render draws it by kind.
 *
 * ⚠️ ON FOR EVERYONE (owner call 2026-09-30). It was behind CREATIVE_V2 while it was being
 * dogfooded; the only switch left is CREATIVE_V2=off, a rollback that needs no deploy.
 *
 * ⚠️ IT DECIDES ONLY THE CONCEPT STEP. Everything after it reads the concept: one that
 * carries `design` takes the v2 road, one that does not takes the old one. So a campaign
 * whose ads were already put up the old way finishes the old way.
 */
export function creativeV2On() {
  return String(process.env.CREATIVE_V2 || "").trim().toLowerCase() !== "off";
}

/** Whether a concept, ad or box angle was written on the v2 road. Pure. */
export const isV2 = (item) => Boolean(item?.design && typeof item.design === "object" && item.design.picture);

/**
 * Whether an angle can be drawn: written whole, with the image model's prompt. Pure.
 * ⚠️ AN AD WRITTEN FOR THE OLD LAYOUT ROUTE HAS NONE (owner call 2026-11-19), so the build writes it
 * again like any unwritten ad (writeOpenBoxes), keeping what it argues.
 */
export const isDrawable = (item) => isV2(item) && Boolean(item.design.image_prompt);
