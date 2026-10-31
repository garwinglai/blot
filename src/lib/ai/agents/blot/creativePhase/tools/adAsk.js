/**
 * The one quick question before Blot makes or remakes a draft ad's picture.
 *
 * ⚠️ THE OWNER GETS THE FIRST SAY ON THE PICTURE, EVERY TIME (owner call 2026-10-03). Regenerate
 * (the button, the approval card's redraw, or asked in chat) and a new ad all open with one short
 * question in chat: say what to change, drop in an ad to build from, drop in their own finished ad,
 * or leave it to Blot. A new ad, or the entire ad again, asks about the angle in the same breath.
 * It replaced a bulleted list of options about the words on the image, which read as a form.
 */

const CHOICES = "name all four ways to answer: they can say what they have in mind, drop in an ad they like for "
  + "you to build from, drop in their own finished ad to run as it is, or leave it to you";

const HOW = "ONE short message in plain words, no bullets and no list of options, then STOP and wait. "
  + "Never pick for them in this turn. ";

const NO_PLUMBING = "Say nothing about what is saved, stored or on file.";

/** The picture again, arguing the same thing. Pure. */
export function pictureAsk({ mediaType = "image", short = false } = {}) {
  // A carousel set in the Format with too few cards gets all of them made: there is no card to pick.
  if (mediaType === "carousel" && short) {
    return `${HOW}It is a carousel that needs its cards. Ask what the cards should show, or whether to leave them to you, and never which card. `
      + `Like: "Anything you want the cards to show, or should I make them?" ${NO_PLUMBING}`;
  }
  // A carousel is redrawn from its own cards (regenerateV2Carousel): no ad to copy, no finished ad to drop in.
  if (mediaType === "carousel") {
    return `${HOW}It is a carousel. Ask whether to redo one card (which) or the whole swipe, and what they would change, or whether to leave it to you. `
      + `They kept what the ad argues, so ask nothing about its angle. Like: "Want me to redo one card or the whole carousel? Tell me what you'd change, or I can take it from here." ${NO_PLUMBING}`;
  }
  return `${HOW}Ask what they would like changed in the picture, or any idea for it: ${CHOICES}. `
    + `They kept what the ad argues, so ask nothing about its angle. `
    + `Like: "What would you change in the picture? Tell me, drop in an ad you like to build from, drop in your own finished ad, or I can take it from here." Their own ad is a separate choice from an ad they like: keep both. ${NO_PLUMBING}`;
}

/** The entire ad again, or a new ad: its angle and its picture, in one breath. Pure. */
export function wholeAdAsk({ currentAngle = null, adNumber = null } = {}) {
  const angle = currentAngle
    ? `whether to keep arguing "${currentAngle}" (say it in plain words) or argue something new, which they can name`
    : "what it should argue, which they can name";
  const like = currentAngle
    ? `"Keep it about [the angle, plainly], or say something new? And for the picture, tell me what you have in mind, drop in an ad you like to build from or your own finished ad, or leave either part to me."`
    : `"What should Ad ${adNumber || "N"} be about, and what should it show? Name an angle or describe the picture, drop in an ad you like to build from or your own finished ad, or I can pick both. I can also show you a few ideas."`;
  return `${HOW}Ask ${angle}, and for the picture ${CHOICES}. Either part can be left to you. `
    + `Do not list or invent angles yourself. Their own ad is a separate choice from an ad they like: keep both. Like: ${like} ${NO_PLUMBING}`;
}

/** How each kind of answer reaches redo_ad with action propose. */
export const REGEN_ANSWERS = "Their answer goes to redo_ad with action propose with regenerate_media true: what they described "
  + "as image_direction (their words quoted); an image they dropped in to build from as reference_image_name with "
  + "use_reference ('exact' when they want it copied, else 'inspired'); their own finished ad as own_ad_image_name; "
  + "'up to you' as owner_said; on a carousel, the one card they named as card_number.";

/** How each kind of answer reaches make_ads with action draft_ad. */
export const BUILD_ANSWERS = "Their answer goes to make_ads with action draft_ad: what they said quoted in owner_said, the angle "
  + "you settled with them in angle (on 'you pick', the one you would bet on), a picture you agreed in picture; an image to build from as reference_image_name with reference_mode; their own finished ad as "
  + "own_ad_image_name; another take on one of the campaign's ads ('like Ad 2 but different') as new_take_on_ad; "
  + "'you pick' with your own angle. When they want ideas to pick from, talk the angles through with them first.";
