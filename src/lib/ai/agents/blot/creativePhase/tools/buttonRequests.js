/**
 * The sentences the app's own buttons send into chat, recognised exactly. Pure.
 *
 * ⚠️ A BUTTON PRESS IS NEVER THE OWNER'S ANSWER (owner call and live test 2026-10-03). The owner gets
 * the first say on the picture every time, and a rule in a tool description did not hold: on the
 * Regenerate button's own sentence Blot drew straight away, following an earlier "leave it to you"
 * in the chat. So a turn whose message IS one of these sentences cannot draw or build; the tool
 * sends Blot to ask its one quick question first (redo_ad with action ask). These are the app's fixed
 * words (regenerateRequest.js, redrawPrompt.js, CreativeStagedView), not a guess at what people type.
 */

// "Regenerate the ad image and the headline for this ad, keeping the same angle. Show me …"
const REGENERATE_PARTS = /^Regenerate (?:the ad image|the carousel images|the ad video)\b[^.]* for this ad, keeping the same angle\./;
const REGENERATE_WHOLE = /^Regenerate the entire ad, including what it argues\./;
// The approval card's redraw button: "Redraw the ad image for ad 3. Show me …"
const REDRAW = /^Redraw the (?:ad image|ad video|carousel images)(?: for ad \d+)?\./;
// "Ask Blot to build it" on an empty ad: "Let's build Ad 4." or "Let's build Ad 4, the X angle."
const BUILD = /^Let's build Ad \d+(?:, the .+ angle)?\.$/;

const clean = (text) => String(text || "").trim();

/** The Regenerate drawer or the redraw button asking for a new picture. */
export const isButtonRedraw = (text) => [REGENERATE_PARTS, REGENERATE_WHOLE, REDRAW].some((re) => re.test(clean(text)));

/** The Regenerate drawer's "Entire ad". */
export const isButtonWholeAd = (text) => REGENERATE_WHOLE.test(clean(text));

/** "Ask Blot to build it" on an ad not built yet. */
export const isButtonBuild = (text) => BUILD.test(clean(text));

export const ASK_FIRST = (wholeAd) => JSON.stringify({
  error: "ask_first",
  hint: "Nothing was made. This message is the button press, not their answer. Call redo_ad with action ask"
    + `${wholeAd ? " and whole_ad true" : ""}, ask its one quick question, and stop.`,
});
