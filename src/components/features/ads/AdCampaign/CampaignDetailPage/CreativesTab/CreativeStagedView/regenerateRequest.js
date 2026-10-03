/**
 * What the Regenerate-ad picker asks Blot for. Pure.
 *
 * ⚠️ PARTS KEEP THE ANGLE, "ENTIRE AD" REOPENS IT (owner call 2026-10-02). Ticking the image or a
 * line asks for a variation of that part arguing the same thing, so Blot never asks about the
 * angle. "Entire ad" ticks every part and asks for the whole ad again, its angle included.
 *
 * ⚠️ A NEW PICTURE IS ASKED ABOUT FIRST (owner call 2026-10-03): with the image or the entire ad
 * ticked, Blot asks one quick question (what to change, an image, or leave it to Blot) before it
 * draws anything. Lines alone are rewritten without asking.
 *
 * ⚠️ No ad number in the sentence. The model's ad_index is 0-based, so a 1-based number in prose
 * invites an off-by-one. The ad's identity rides in the auto-send payload as data.
 */
export const WHOLE_KEY = "__whole__";
export const IMAGE_KEY = "__image__";

export const COPY_FIELDS = [
  { key: "headline", label: "Headline", phrase: "headline" },
  { key: "primary_text", label: "Primary text", phrase: "primary text" },
  { key: "description", label: "Description", phrase: "description" },
];

// The picture is called what it is on this ad, so the checkbox matches the Format field above it.
export function imageLabel(mediaType) {
  if (mediaType === "carousel") return "Carousel images";
  if (mediaType === "video") return "Ad video";
  return "Ad image";
}

function imagePhrase(mediaType) {
  if (mediaType === "carousel") return "the carousel images";
  if (mediaType === "video") return "the ad video";
  return "the ad image";
}

function joinHuman(words) {
  if (words.length <= 1) return words[0] || "";
  if (words.length === 2) return `${words[0]} and ${words[1]}`;
  return `${words.slice(0, -1).join(", ")}, and ${words[words.length - 1]}`;
}

const PART_KEYS = [IMAGE_KEY, ...COPY_FIELDS.map((f) => f.key)];

/** The selection after a tick: "Entire ad" ticks every part, and unticking any part unticks it. */
export function toggleSelection(selected, key) {
  const next = new Set(selected);
  if (key === WHOLE_KEY) return next.has(WHOLE_KEY) ? new Set() : new Set([WHOLE_KEY, ...PART_KEYS]);
  if (next.has(key)) {
    next.delete(key);
    next.delete(WHOLE_KEY);
  } else next.add(key);
  return next;
}

/** The message sent to Blot, or null when nothing is ticked. */
export function regenerateMessage(selected, mediaType = "image") {
  const show = "Show me the new version for approval before changing anything.";
  if (selected.has(WHOLE_KEY)) return `Regenerate the entire ad, including what it argues. Ask me what I want for it first. ${show}`;
  const phrases = [];
  if (selected.has(IMAGE_KEY)) phrases.push(imagePhrase(mediaType));
  for (const f of COPY_FIELDS) if (selected.has(f.key)) phrases.push(`the ${f.phrase}`);
  if (!phrases.length) return null;
  const ask = selected.has(IMAGE_KEY) ? " Ask me what I'd like changed first." : "";
  return `Regenerate ${joinHuman(phrases)} for this ad, keeping the same angle.${ask} ${show}`;
}
