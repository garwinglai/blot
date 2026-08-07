/**
 * The rows on the redraw picker, and the instruction each one sends.
 *
 * Pure so the one rule that matters is testable without a DOM: NEVER offer to
 * keep words we can't name. An ad built before the box stored its overlay has no
 * record of what its picture says, and a "keep the words" row there would put
 * the user back where they started — told the headline carried over while
 * looking at a clean image.
 *
 * Each row sends a full instruction rather than a bare label, because the value
 * goes into the conversation as the user's own message and has to read like one.
 */

export function buildRedrawOptions(currentWords = null) {
  const words = typeof currentWords === "string" && currentWords.trim() ? currentWords.trim() : null;
  return [
    words && {
      id: "keep",
      title: "Keep the words, new picture",
      description: `The image keeps "${words}"`,
      // The words travel IN the instruction, not just as a mode. They may have
      // come from reading them off the current image rather than from a stored
      // record, and in that case there is nothing on the ad to look them up from
      // later — a bare "keep them" would come back silent again. Quoting them
      // also means the user's own message says exactly what they agreed to.
      sendValue: `Keep the words exactly as they are: "${words}". Just redraw the picture.`,
    },
    {
      id: "new",
      title: words ? "Write new words for it" : "Put new words on it",
      description: "Blot writes a line that fits the new shot",
      sendValue: "Redraw it and write new words for the image.",
    },
    {
      id: "none",
      title: "No text on it",
      description: "Just the photograph",
      sendValue: "Redraw it with no text on the image at all.",
    },
    // Deliberately a row, not a default. Another take is often exactly what
    // someone wants — the point is that they chose it.
    {
      id: "blot",
      title: "Your call",
      description: "Blot decides the shot and the words",
      sendValue: "Your call — redraw it however you think works best.",
    },
  ].filter(Boolean);
}
