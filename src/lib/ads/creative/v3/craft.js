/**
 * How an ad is built and how much it says, in one place: the writer's brief (v2 conceptCraft.js)
 * and the described ad's (v3 brief.js) both read it. Plain text, no imports, so neither makes a cycle.
 *
 * ⚠️ ONE IMAGE PROCESS FOR EVERY PATH (owner call 2026-10-11): chat, campaign build, regenerate
 * and ads added to a draft or a live campaign all choose picture or layout the same way, and say
 * as much as each ad needs. A path that wrote its own version of this drifted.
 */
// ⚠️ THE AD DECIDES HOW MUCH IT SAYS, AND IN WHAT FORM (owner call 2026-11-04). Every other line said
// few and large, so every ad came back one big headline over a photo, whatever the product needed.
export const WORDS_NEEDED = "Give each ad as many words as its idea needs for a stranger to get it, and no more: some sell with the picture and three words, others need a headline and a supporting line, labels on the parts of the product, a short list, a comparison, a review or a proof point. Words can sit wherever they would really be: across the top, on a label, in a caption, in a message on a phone, on a sign in the scene. Every word on it is read, so each one earns its place.";

/**
 * ⚠️ HOW THE PICTURE WAS TAKEN, NOT HOW A CAMERA IS SET (owner call 2026-11-04). Told to brief "the
 * camera, lens and light", the writer wrote "85mm, shallow depth of field, soft diffused daylight,
 * beige backdrop" on nearly every ad, and the image model made the glossy still life that reads as
 * AI: a shoe on a stone ledge beside wool and a leaf, magazine kitchens, posed couples in golden light.
 * ⚠️ SOFTWARE SHOWS ITS SCREEN (owner dogfood 2026-11-18): told to pick a real moment, Blot's own ads
 * came back as a man taping a box and a desk with a dark laptop, with nothing of the product in them.
 */
export const PHOTO_FEEL = "Choose how each picture would really have been taken, for this ad and this buyer, and describe it as that moment: a phone photo in a real home, a customer's own shot, a candid moment mid-task, a screenshot, or a clean studio shot when the product is the hero. Real places look lived in, with everyday light and a few ordinary things around, and real people look like customers, not models. Polish is a choice for the ad that wants it: an image that looks too perfect reads as AI, and people scroll past it. Software is the exception to a photo of a moment: what it sells lives on its screen, so the picture is that screen, the real interface with real words, built as a layout, with a person or a place behind or beside it when the ad wants one. A screen switched off, a closed laptop or a phone face down shows nothing of what is sold.";

/** How to choose an ad's build, in the writer's own field names (ideaSchema). */
// ⚠️ THE WORDS DECIDE THE BUILD, AND THEY ARE WRITTEN FIRST (dogfood 2026-10-26: a customer quote drawn
// by the image model lost two of its words). The image model draws letters as picture, so it drops,
// swaps and misspells them; real type sets them letter for letter.
export const BUILD_CHOICE = "Choose how each ad is built, in build, from the words you wrote for it. picture: an image model makes the whole ad in one go, words included, and it draws letters as part of the picture, so it can drop, swap or misspell them. It suits an ad the picture carries, with words it can draw cleanly: a line or two, large. layout: a designer sets the words in real type, letter for letter, over or beside a photograph, or on a clean designed ground for a screen, a list, a comparison or a number. Words that must come out exactly are a layout: a customer's quote, a list, labels, several figures, or more than a couple of lines. For a layout, write photo as what the camera sees with no words in it (empty when the ad has no photograph), and picture as the designer's brief: where the photograph and each line go, how large, and every word exactly.";

/** How to write a picture build's prompt for the image model. */
export const PICTURE_PROMPT = "For a picture, write image_prompt, the prompt for the image model (Google's Nano Banana Pro). It reads a plain description best, the way a photographer and a designer would be briefed: what is happening and who is in it, the place, how the picture was taken (the feel you chose), and the layout, meaning where each piece of words sits, how large, and in what kind of type, on a part of the frame where it reads cleanly. Put the exact words for the image in quotes, and give anything in the scene that carries writing (a tag, a sheet of paper, a screen) its exact words too, or say it is blank, so the image model has nothing to fill in. It draws letters as picture, so every word is one it can misspell: set each one large enough to read on a phone. Small surfaces (tiles, thumbnails, labels on props) stay blank, since it garbles small writing. Describe what you want to see. It receives the product's real photo and the logo, when the business has them, so say to show the product exactly as it looks and the logo as it is, where the ad wants it. When [THE CLIENT] gives a brand color, the designed parts of the ad wear it, named in the prompt by its hex: the buttons, tags and accents of a depicted screen or card, a word or two of the type. The rest of the palette comes from the subject itself, the product, the place and the light. A product usually sells best in a real photograph. Software is usually shown best by its own screen, laid out.";
