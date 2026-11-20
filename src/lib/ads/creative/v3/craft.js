/**
 * How an ad's picture is briefed and how much it says, in one place: the writer's brief (v2
 * conceptCraft.js) and the described ad's (v3 brief.js) both read it. Plain text, no imports, so
 * neither makes a cycle.
 *
 * ⚠️ ONE IMAGE PROCESS FOR EVERY PATH (owner calls 2026-10-11, 2026-11-19): chat, campaign build,
 * regenerate and ads added to a draft or a live campaign all brief the image model the same way.
 * ⚠️ THE IMAGE MODEL MAKES EVERY AD (owner call 2026-11-19). The HTML layout route lost the blind
 * test 7-5 (headlines cut by bubbles, invisible text, collisions); the image model, asked for a
 * designed graphic, set software ads cleanly with their real screens. A path that wrote its own
 * version of this drifted.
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
 * As a designed graphic (2026-11-19) they read as the product, with the brand's color on the parts.
 */
export const PHOTO_FEEL = "Choose how each picture would really have been taken, for this ad and this buyer, and describe it as that moment: a phone photo in a real home, a customer's own shot, a candid moment mid-task, a screenshot, or a clean studio shot when the product is the hero. Real places look lived in, with everyday light and a few ordinary things around, and real people look like customers, not models. Polish is a choice for the ad that wants it: an image that looks too perfect reads as AI, and people scroll past it. Software is the exception to a photo of a moment: what it sells lives on its screen, so the picture shows that screen, the real interface with real words. Choose for each ad how to show it: as a clean designed graphic, a plain background with the product's own cards, steps or a simple diagram set like a designed ad, or as the screen in a real place with a person beside it. A screen switched off, a closed laptop or a phone face down shows nothing of what is sold.";

/**
 * How to write image_prompt. ⚠️ THE WORDS ARE DRAWN, SO THEY ARE SPELLED OUT AND LARGE (dogfood
 * 2026-10-26: a customer quote drawn by the image model lost two of its words); the look reads every
 * one on the finished ad and has it drawn again when one is wrong (drawAd).
 */
export const PICTURE_PROMPT = "The image model (Google's Nano Banana Pro) makes each whole ad in one go, words included, from image_prompt, which you write. It reads a plain description best, the way a photographer and a designer would be briefed: what is happening and who is in it, the place, how the picture was taken (the feel you chose), and the layout, meaning where each piece of words sits, how large, and in what kind of type, on a part of the frame where it reads cleanly. Put the exact words for the image in quotes, and give anything in the scene that carries writing (a tag, a sheet of paper, a screen) its exact words too, or say it is blank, so the image model has nothing to fill in. It draws letters as picture, so every word is one it can misspell: set each one at a size that reads on a phone. Brief the proportions the way a designer sets them: generous margins at every edge, the headline the largest type yet filling no more than about a quarter of the frame, supporting words clearly smaller, buttons, cards and screens at the size they really are on a phone, and open space around each part so the eye lands on one thing first. Small surfaces (tiles, thumbnails, labels on props) stay blank, since it garbles small writing. Describe what you want to see. It receives the product's real photo and the logo, when the business has them, so say to show the product exactly as it looks and the logo as it is, where the ad wants it. When [THE CLIENT] gives a brand color, it is a highlight, named in the prompt by its hex, on a small share of the frame: a button, a tag, the accents of a depicted screen or card, an underline or a word or two of the type. Backgrounds, panels and bands take their color from the subject itself (the product, the place and the light) or from a quiet neutral like white, off-white, soft grey or black, so the highlight stands out against them. A product usually sells best in a real photograph.";
