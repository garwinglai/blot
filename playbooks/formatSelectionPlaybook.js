/**
 * The ad formats and what each needs, for the prompts that talk about format.
 *
 * ⚠️ BLOT DRAWS SINGLE IMAGES ONLY (owner call 2026-11-19). Video is coming soon, and carousel
 * cards were laid out as HTML, a route that went when every ad moved to the image model. So there
 * is no format decision at build: offering one has Blot ask a question nothing can act on. An
 * owner's own clip still runs as a video, and their own images can make a carousel in the editor.
 */

export const CREATIVE_FORMATS = ["image", "video", "carousel"];

/** Each format's label and what it takes to make one. No opinion on when to use it. */
export const FORMAT_MENU = {
  image: { label: "Single image", requires: "nothing — Blot generates it from the product photo" },
  video: { label: "Single video", requires: "the user's own clip — Blot cannot make a video yet (coming soon)" },
  carousel: { label: "Carousel", requires: "the user's own images, set as its cards in the editor — Blot draws no carousel cards" },
};

/** The prompt block for the build: one format, so nothing to choose or ask. */
export function renderFormatMenu() {
  return "[CREATIVE FORMAT] Every ad is a single image right now. There is no format decision to make and nothing to ask the user about it — do not offer, recommend or discuss video or carousel as options for this campaign. Set each angle's recommended_format to \"image\" when you build.";
}

/** Labels only, for a tool description: the formats the calling surface can use. */
export function compactFormatMenu(formats = CREATIVE_FORMATS) {
  return formats.filter((f) => FORMAT_MENU[f]).map((f) => FORMAT_MENU[f].label).join(", ");
}
