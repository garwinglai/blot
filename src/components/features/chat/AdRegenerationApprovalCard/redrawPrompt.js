/**
 * The message the redraw button sends into chat.
 *
 * The button used to POST straight to /redraft-part with nothing but the part
 * name, so a picture could only ever be re-rolled blind — same brief, same
 * money, usually the same place. Asking in chat instead makes it steerable
 * without spending any of the card on a text box, and leaves a record of what
 * was asked for in the conversation.
 *
 * It deliberately says nothing about WHAT should be different, because that is
 * the whole point: this sentence is a QUESTION-OPENER, not a brief. Blot reads
 * it, looks at the picture, and asks what to keep (ask_redraw_options). A
 * direction here would look like an answer it already has, and it would skip
 * asking.
 */

/** "Ad image" / "Ad video" / "Carousel images", set by buildMediaChange. */
function mediaLabel(change) {
  return (change?.label || "Ad image").toLowerCase();
}

export function buildRedrawPrompt(change, adIndex) {
  return `${buildRedrawLabel(change, adIndex)} `
    + "Show me the new version for approval before changing anything.";
}

/**
 * What the user's own chat bubble reads. The approval clause above is addressed
 * to Blot, not to them: they clicked a button, and seeing themselves say "show
 * me the new version for approval before changing anything" reads like the app
 * typed for them. Display only. Blot still gets the whole sentence.
 */
export function buildRedrawLabel(change, adIndex) {
  // Ad indexes are 0-based in the draft and 1-based everywhere a person sees
  // them. Blot reads this too, so it gets the number the user would say.
  const n = Number.isInteger(adIndex) ? adIndex + 1 : null;
  const which = n ? ` for ad ${n}` : "";
  return `Redraw the ${mediaLabel(change)}${which}.`;
}
