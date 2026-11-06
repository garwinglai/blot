/**
 * Blot lays out a v2 ad as one HTML page, so code sets every letter.
 *
 * The brief is the experiment's (2026-09-29) with the three things its renders got wrong
 * said as what to do instead: the logo file already carries the name, interface text has
 * to read on a phone, and every word and number on it comes from the ad's own words.
 */
import { generateTextWithFallback } from "@/lib/ai/core/router";

// ⚠️ AN UNCLOSED FENCE IS STILL THE PAGE. Test set 2026-10-01: a 46-tile ad wall ran out of room
// before the closing fence, the whole reply was rendered as HTML, and the ad showed "```html" on black.
export const pick = (text) => {
  const s = String(text || "");
  const m = s.match(/```html\s*([\s\S]*?)(?:```|$)/);
  return (m ? m[1] : s).trim();
};

// ⚠️ ONLY A REAL CUSTOMER'S WORDS GO IN QUOTE MARKS (test set round 10, 2026-10-01): handed no
// quotes, a layout set its own rewording of a review as a quote and credited it to "a founder".
// Null means the caller did not look (no list), an empty list means the business has none.
const quoteRule = (quotes) => {
  if (!Array.isArray(quotes)) return "A quote is credited to no one.";
  return quotes.length
    ? `Only these are a customer's words, and only these may be set as a quote, exactly as written: ${quotes.slice(0, 6).map((q) => `"${q}"`).join(" ")} A quote may be shortened with "...", and it is credited to no one: no name, initials, dash or line under it, and never the business's own name, which reads as the business praising itself. No stars or rating beside a quote: that would say what this one customer gave, which is not known. The logo signs the ad, apart from the quote.`
    : "Set no words as a customer quote, and credit nothing to a customer.";
};

const TONE = {
  light: "The logo is light-colored, so it needs a dark area behind it.",
  dark: "The logo is dark, so it needs a light area behind it.",
  mid: "The logo is mid-toned, so it needs a clearly lighter or darker area behind it.",
};

// ⚠️ THE ATTACHED AD IS FOLLOWED, NEVER COPIED (owner call 2026-10-03, migration item 4).
const FOLLOW = {
  exact: "The attached image is the ad to follow. Rebuild its layout and look exactly: the same arrangement and proportions, the same type sizes, weights and feel, the same colors and kind of ground, with this ad's own words, photograph and logo in their places.",
  like: "The attached image is an ad the owner likes. Keep its structure and its look and feel (where things sit, the type, the colors, the mood), filled with this ad's own content, which need not show the same items.",
};

// ⚠️ THE DEVICE FITS THE SCREENSHOT (reference trial 2026-10-03): a wide screenshot set in an upright
// phone sat between thick black bands. The shape is measured, and the device is chosen to fit it.
// Trial 2026-10-03 again: a drawn avatar and message bar framed a screenshot that had its own bar.
const SCREEN_FIT = {
  landscape: "It is wide, so show it in a laptop, a browser window or a phone turned sideways, filling the screen.",
  portrait: "It is tall, so show it in an upright phone, filling the screen.",
  square: "It is square, so show it in a tablet or a square card, filling it.",
};

export function adHtmlBrief({ ad, brand, width, height, hasLogo, logoTone = null, hasPhoto, hasProduct = false, quotes = null, overflow = [], reference = null, hasScreen = false, screenShape = null, card = null, setLook = null }) {
  const copy = [ad.headline && `headline "${ad.headline}"`, ad.primary_text && `primary text "${ad.primary_text}"`, ad.description && `description "${ad.description}"`].filter(Boolean);
  return [
    `Build this Meta feed ad as one self-contained HTML file, exactly ${width}x${height} px (body margin 0, overflow hidden).`,
    // ⚠️ ONE BRAND COLOR, NEVER THE PALETTE (owner call 2026-10-01). Handed the kit's hex list, every
    // ad stayed inside it, in the experiment too (all 12 Blot ads purple); Northgate, with none on
    // file, got the richest palettes of the test. "Use them as accents" never held.
    brand.color
      // ⚠️ NOT "A PILL, A HIGHLIGHTED WORD" (dogfood 2026-10-26): named as the examples, 5 of 9 ads set
      // a coloured box behind a word, and the review read one as a tappable button.
      ? `Brand: ${brand.name}. Its color is ${brand.color}, for a touch or two: a word set in that color, a button or avatar inside a depicted screen. A headline or quote has no highlight box behind any of its words. Build the rest of the palette from the subject itself, the product, the photograph and the setting, so it looks designed.`
      : `Brand: ${brand.name}. Choose a palette that fits the subject, so it looks designed.`,
    brand.fonts?.length ? `The brand's typeface: ${brand.fonts.join(", ")} (Google Fonts). Use it where it suits.` : null,
    ad.label ? `The ad argues: ${ad.label}.${ad.buyer_reason ? ` Why this buyer acts on it: ${ad.buyer_reason}` : ""}` : null,
    `Format: ${ad.design.format}.`,
    // ⚠️ ONLY WHAT IT NAMES (regenerate trial 2026-10-02): a chart of a dying ad, for a photo studio
    // with no product, came back with a drawn serum bottle labeled with the studio's own name.
    `What the image shows, and all it shows: ${ad.design.picture}`,
    card ? cardLine(card, setLook) : null,
    reference?.url ? `${FOLLOW[reference.mode] || FOLLOW.like} None of the attached ad's words, numbers, logo or product appear.` : null,
    hasScreen ? `The owner's screenshot is at SCREEN_URL. Show it whole inside the device in the picture, as the real image, never redrawn or covered. Draw the device's real body (its bezel, edges and shadow) and let the screenshot be its whole screen, with no notch or anything else over it. ${SCREEN_FIT[screenShape] || "Fit the device to its shape so it fills the screen, with no empty bands."}` : null,
    ad.hook ? `Words on the image, exactly: "${ad.hook}"` : "No large words on the image beyond what lives inside a depicted screen or conversation.",
    copy.length ? `The ad's copy, which Meta shows around the image: ${copy.join(", ")}.` : null,
    // ⚠️ NOT THE COPY ITSELF. Round 1 of the test set (2026-10-01) set the whole primary text and
    // headline on the image, where Meta already shows them under it.
    // ⚠️ AND NOTHING EXTRA (owner call 2026-10-01). "Supporting type is welcome" filled ads with pills
    // that said what the picture already did ("One in, twenty out"), and pulled focus from it.
    // ⚠️ THE IDEA'S WORDS, IN THE PARTS IT GIVES THEM (owner call 2026-11-04): "at most one small line"
    // capped every layout at a headline; an ad that needs labels or a review now gets them as written.
    "Set what the idea asks for: its words, each piece where and how large the brief says, its picture, the logo. Add no words of your own: every word on it gets read, labels, badges and status lines too. The headline and primary text already run around the image, so never set them on it again. Every word and number comes from what is written here and keeps the meaning it has here. Punctuate with commas and full stops.",
    quoteRule(quotes),
    hasPhoto && ad.design.render === "photo" ? "The photograph is at PHOTO_URL. Make it the main visual (object-fit: cover) and set the words over or beside it in real type, readable on a phone." : null,
    // ⚠️ THE PHOTOGRAPH IS THE PICTURE, NOT ITS LEFT HALF (dogfood 2026-10-02): told to use it "for
    // the one real thing", the writer put a photo already holding the product AND its 20 ads in a
    // side panel and built the 20 ads again beside it from shapes.
    hasPhoto && ad.design.render !== "photo" ? "The photograph is at PHOTO_URL. It holds everything real this picture shows: the product, the whole set, both sides. Use it once, large, as the picture, cropped with object-position where a side needs only part of it, and build only the words, interface and arrows around it." : null,
    !hasPhoto && hasProduct ? "The product's own photo is at PRODUCT_URL. Wherever the ad shows this product, use that image (object-fit: contain), never a drawing of it. It shows this one product, so never use it for a different one." : null,
    !hasPhoto && !hasProduct ? "There is no product photo, so show the product through its own screen, its words or type, never an image of it." : null,
    // ⚠️ DOGFOOD 2026-10-02: with no photograph for it, a "generated ad" came out as a CSS bottle and a
    // board of 20 ads as flat bottle icons. A real thing drawn in shapes reads as a placeholder.
    "Real things, a product, a person, a place, an ad made for someone, appear only as a photograph named here. Build everything else from type, interface and color.",
    hasLogo
      ? "The logo is at LOGO_URL and already contains the brand's name, so place it once, small, on its own, without the name set again beside it. Give it a height and let its width follow (object-fit: contain), so it is never cropped. A depicted app's avatar is a plain circle in the brand's color."
      : `There is no logo file. Set "${brand.name}" small in type as the sign-off.`,
    hasLogo && TONE[logoTone] ? TONE[logoTone] : null,
    // ⚠️ "GENEROUS SPACE" LEFT HALF THE FRAME EMPTY (A/B 2026-10-26, both models): comparison columns
    // with two words at the bottom, a quote card blank below its quote, a chat with an empty third.
    // ⚠️ THE AD'S OWN FEEL, NOT FIGMA POLISH (owner call 2026-11-04): told to look built in Figma with
    // large confident type, every layout came back the same polished template.
    "Make it feel the way this ad's picture and format ask for, from a clean designed card to something that looks posted by a person: one clear place the eye lands first, type sized to what each piece says (the main line large, labels and supporting lines smaller, all readable), real-looking interface details with real words, and the whole frame in use, each panel or column sized to what it holds so no part of the ad sits empty. In a comparison, the side with less to say gets less room, or both sides share one photograph. Where the layout shows photos or videos, the photograph fills them. When the photograph already holds a set of shots or both sides of a comparison, show it whole or each side from it, since its shots are the variety and the proof. Never repeat one image across tiles, and never leave a blank or colored tile, which reads as unfinished.",
    "The ad shows about 400px wide on a phone, so set every word at 24px or more, inside a depicted screen too, with strong contrast against what is behind it. Text smaller than that is noise: leave it out.",
    "This is only the picture inside the post. Meta draws the post around it (the page name, Sponsored, the primary text, the headline and the button), so draw none of those, and no button outside a depicted screen.",
    overflow.length ? `The last version had these problems: ${overflow.join("; ")}. Fix every one, keeping every line inside the frame and using only the images named here.` : null,
    // ⚠️ NAME ONLY THE IMAGES THAT EXIST (round 11, 2026-10-01): listed with no product photo on file,
    // PRODUCT_URL was used anyway, replaced with nothing, and the ad shipped an empty image box.
    `Google Fonts via <link> are fine. The only images are ${[hasPhoto && "PHOTO_URL", hasProduct && "PRODUCT_URL", hasLogo && "LOGO_URL", hasScreen && "SCREEN_URL"].filter(Boolean).join(", ") || "none"}; anything else is built in HTML and CSS from type, interface and color. Output only the HTML in one \`\`\`html block.`,
  ].filter(Boolean).join("\n");
}

/**
 * ⚠️ A CAROUSEL'S CARDS ARE ONE AD (migration item 4, 2026-10-03). Card 1 is drawn first and sets the
 * look; every later card is given card 1's image and HTML to follow, so the set reads as one ad
 * while each card shows its own content. Pure.
 */
export function cardLine({ index, count }, setLook = null) {
  if (!setLook?.html) {
    return `This is card ${index + 1} of ${count} in a carousel people swipe, square. Its look sets the look of every card, `
      + "so build a clear system the others can follow: one type pairing, one palette, one margin, the logo in one place.";
  }
  return `This is card ${index + 1} of ${count} in a carousel people swipe. Card 1 (the attached image, built by the HTML below) `
    + "set the look: use its fonts, type sizes, colors, margins, logo placement and layout system, so the set reads as one ad, "
    + "and show only this card's own content. Card 1's HTML:\n```html\n" + setLook.html + "\n```";
}

/** @returns {Promise<string>} the HTML, with PHOTO_URL / LOGO_URL placeholders still in it */
export async function writeAdHtml(args) {
  const brief = adHtmlBrief(args);
  // The reference ad goes in as an image the layout can see; the brief says how to follow it.
  // So does card 1 of a carousel, for the cards after it.
  const images = [args.reference?.url, args.setLook?.url].filter(Boolean);
  const input = images.length
    ? { messages: [{ role: "user", content: [{ type: "text", text: brief }, ...images.map((u) => ({ type: "image", image: new URL(u) }))] }] }
    : { prompt: brief };
  const result = await generateTextWithFallback("analysis", {
    ...input,
    // Thinking shares this budget with the page, so a dense layout needs room, but not so much that
    // one call outlasts a build's lease (dogfood 2026-10-02: 18k tokens, 3 minutes). A page cut off at
    // the cap still parses (pick) and its faults go to the redraw.
    maxOutputTokens: 16000,
    meter: args.meter,
    // ⚠️ A REDRAW FIXES NAMED FAULTS, SO IT THINKS LESS (dogfood 2026-10-02). At medium effort a redraw
    // ran to 13-18k output tokens and 2-3 minutes, and a build went quiet past its lease mid-ad.
    providerOptions: { anthropic: { thinking: { type: "adaptive" }, effort: args.overflow?.length ? "low" : "medium" } },
  }, "claude-sonnet-5");
  if (result.finishReason === "length") console.warn("[writeAdHtml] the layout ran out of room before it finished");
  return pick(result.text);
}
