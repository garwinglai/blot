/**
 * A v2 concept whose picture the owner described, with their words as the picture. Pure.
 *
 * ⚠️ THEIR WORDS, EXACTLY, AND THE V2 RENDER STILL DRAWS IT (owner call 2026-10-01). A described
 * picture used to knock the ad off the v2 road (picture_direction), onto the old art director.
 * Now the description is the picture and the photo word for word, nothing added or reworded, and
 * the concept's own words and copy, which the owner picked it for, stay.
 */
export function withOwnerPicture(concept, description, drawn = null) {
  const words = String(description || "").trim();
  if (!words) return concept;
  // Read (drawOwnerPicture): the words they asked for replace the concept's line, and only the
  // photograph in it goes to the image model. Unread: their words are both, as before.
  const photo = drawn ? drawn.photo : words;
  return {
    ...concept,
    ...(drawn?.hook && { hook: drawn.hook }),
    // Their words, exactly, then what Blot chose where they left it open, marked as Blot's.
    design: { format: "the owner's own picture", picture: drawn?.picks ? `${words}\nBlot's pick: ${drawn.picks}` : words, render: drawn?.render || "designed", photo, owner_described: true },
  };
}
