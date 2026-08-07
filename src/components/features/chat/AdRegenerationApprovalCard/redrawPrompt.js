/**
 * The sentence the redraw button drops into the chat composer.
 *
 * The button used to POST straight to /redraft-part with nothing but the part
 * name, so a picture could only ever be re-rolled blind — same brief, same
 * money, usually the same place. Handing the ask to the composer instead makes
 * it steerable without spending any of the card on a text box, and leaves a
 * record of what was asked for in the conversation.
 *
 * It deliberately says nothing about WHAT should be different. Clicking a
 * button is not a brief, and the picture on screen came out of a considered
 * prompt. Blot asks that question itself (ask_redraw_options) when the user
 * sends this untouched, so a direction here would look like an answer it
 * already has.
 */

/** "Ad image" / "Ad video" / "Carousel images", set by buildMediaChange. */
function mediaLabel(change) {
  return (change?.label || "Ad image").toLowerCase();
}

export function buildRedrawPrompt(change, adIndex) {
  // Ad indexes are 0-based in the draft and 1-based everywhere a person sees
  // them. Blot reads this sentence, so it gets the number the user would say.
  const n = Number.isInteger(adIndex) ? adIndex + 1 : null;
  const which = n ? ` for ad ${n}` : "";
  return `Redraw the ${mediaLabel(change)}${which}. `
    + "Show me the new version for approval before changing anything.";
}
