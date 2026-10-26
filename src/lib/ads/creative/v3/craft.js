/**
 * How an ad is built and how much it says, in one place: the writer's brief (v2 conceptCraft.js)
 * and the described ad's (v3 brief.js) both read it. Plain text, no imports, so neither makes a cycle.
 *
 * ⚠️ ONE IMAGE PROCESS FOR EVERY PATH (owner call 2026-10-11): chat, campaign build, regenerate
 * and ads added to a draft or a live campaign all choose picture or layout the same way, and say
 * as much as each ad needs. A path that wrote its own version of this drifted.
 */
export const WORDS_NEEDED = "Give each ad as many words as its idea needs for a stranger to get it, and no more: some sell with the picture and three words, others need a headline and a supporting line, a short list, a comparison or a proof point. Every word on it is read, so each one earns its place.";

/** How to choose an ad's build, in the writer's own field names (ideaSchema). */
export const BUILD_CHOICE = "Choose how each ad is built, in build. picture: an image model makes the whole ad in one go, words included. It is best when the picture carries the ad and its words are few and large, since it misspells long or small text. layout: a designer sets the words in real type over or beside a photograph, or on a clean designed ground for a screen, a list, a comparison or a number. It is best when the ad needs more words, smaller lines, or a product's own screen. For a layout, write photo as what the camera sees with no words in it (empty when the ad has no photograph), and picture as the designer's brief: where the photograph and each line go, how large, and every word exactly.";

/** How to write a picture build's prompt for the image model. */
export const PICTURE_PROMPT = "For a picture, write image_prompt, the prompt for the image model (Google's Nano Banana Pro). It reads a plain description best, the way a photographer and a designer would be briefed: the subject and what is happening, the setting, the camera, lens and light, and the layout, meaning where the words sit, how large, and in what kind of type. Put the exact words for the image in quotes, and give anything in the scene that carries writing (a tag, a sheet of paper, a screen) its exact words too, or say it is blank, so the image model has nothing to fill in. Every extra word is one more it can misspell, so keep the words few and large enough to read on a phone. Small surfaces (tiles, thumbnails, labels on props) stay blank, since it garbles small writing. Describe what you want to see. It receives the product's real photo and the logo, when the business has them, so say to show the product exactly as it looks and the logo as it is, where the ad wants it. A product usually sells best in a real photograph. Software is usually shown best by its own screen, laid out.";
