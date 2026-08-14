// Detect a "reshape my image to <ratio>" instruction inside a free-text edit
// prompt so it routes to AI outpaint (which actually changes the frame) instead
// of an in-place nano-banana edit (which can't reshape the canvas). Deterministic
// parse, not AI — per the "deterministic over AI for transformations" rule.

// Named aspect-ratio words → { value: width/height, label }.
const NAMED = {
  square: { value: 1, label: "1:1" },
  portrait: { value: 4 / 5, label: "4:5" },
  vertical: { value: 9 / 16, label: "9:16" },
  story: { value: 9 / 16, label: "9:16" },
  reel: { value: 9 / 16, label: "9:16" },
  landscape: { value: 16 / 9, label: "16:9" },
  widescreen: { value: 16 / 9, label: "16:9" },
};

// Words that signal "change the shape", not "change the content". Required so a
// scene description like "put it on a 16:9 billboard" doesn't trigger a reshape.
const RESHAPE_VERB =
  /\b(reshape|resize|re-?shape|aspect|ratio|format|outpaint|extend|change|convert|crop|turn|make)\b/i;

// A numeric ratio: 4:5, 16:9, 4x5, 9 : 16, or a decimal like 1.91:1.
const NUMERIC = /(\d+(?:\.\d+)?)\s*[:x×]\s*(\d+(?:\.\d+)?)/;

/**
 * Returns { value, label } for a reshape request, or null. value = width/height.
 * Any ratio parses; the caller snaps it to the nearest one the model can render
 * (nearestModelAspect), so this does not need its own notion of what's possible.
 */
export function parseReshapeIntent(text) {
  if (!text || !RESHAPE_VERB.test(text)) return null;

  const m = text.match(NUMERIC);
  if (m) {
    const w = parseFloat(m[1]);
    const h = parseFloat(m[2]);
    if (w > 0 && h > 0) return { value: w / h, label: `${m[1]}:${m[2]}` };
  }

  const lower = text.toLowerCase();
  for (const key of Object.keys(NAMED)) {
    if (new RegExp(`\\b${key}\\b`).test(lower)) return NAMED[key];
  }
  return null;
}
