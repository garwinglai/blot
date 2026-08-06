/**
 * Streaming twin of stripGeneratedImageMarkdown (sanitizeContent.js).
 *
 * The image tools hand the model their result URL, and the model routinely
 * parrots it back as `![Your ad](https://…signed-url…)`. The persisted message
 * already has that stripped, but the LIVE stream did not: the raw text went out
 * chunk by chunk, so the user watched a 200-character URL type itself across
 * the bubble, hang, resolve into a small inline image, and only then get
 * replaced by the real card on `done`.
 *
 * This holds text back the moment it could be the start of a markdown image and
 * releases it once we can tell. A completed image that points at one of this
 * turn's generated entries is dropped (the card is the canonical render); every
 * other inline image (a logo, a #-asset thumbnail) passes through untouched.
 */

// A complete markdown image. Alt holds no "]", url holds no ")" — true for the
// signed storage URLs we emit (base64url tokens use - and _, never parens).
const IMAGE_RE = /^!\[[^\]]*\]\([^)]*\)/;
// A viable PREFIX of one: mid-alt, just closed the alt, mid-url.
const PARTIAL_RE = /^!\[[^\]]*(?:\](?:\([^)]*)?)?$/;
// A model that opens "![" and never closes it would hold the whole reply
// hostage. Past this many held characters, give up and let the text through.
const MAX_HELD = 2000;

/**
 * @param {() => Array<{id?: string, url?: string}>} getGeneratedImages — read
 *   live, since the tool result lands before the model narrates it.
 * @returns {{feed: (chunk: string) => string, flush: () => string}}
 */
export function createStreamedImageFilter(getGeneratedImages) {
  let held = "";

  const isGeneratedImage = (match) => {
    const entries = getGeneratedImages?.() || [];
    return entries
      .flatMap((e) => [e?.id, e?.url])
      .filter(Boolean)
      .some((key) => match.includes(key));
  };

  // Release everything we can judge; keep the rest in `held`. On flush nothing
  // is held back — the stream is over, so an unclosed "![" was never an image.
  const drain = (flush) => {
    let out = "";
    for (;;) {
      const start = held.indexOf("![");
      if (start === -1) {
        // A trailing "!" could become "![" in the next chunk.
        const keep = !flush && held.endsWith("!") ? 1 : 0;
        out += held.slice(0, held.length - keep);
        held = held.slice(held.length - keep);
        return out;
      }
      out += held.slice(0, start);
      held = held.slice(start);

      const complete = IMAGE_RE.exec(held);
      if (complete) {
        if (!isGeneratedImage(complete[0])) out += complete[0];
        held = held.slice(complete[0].length);
        continue;
      }
      if (!flush && held.length <= MAX_HELD && PARTIAL_RE.test(held)) return out;
      // Not an image after all ("![foo] bar"), or we waited long enough.
      out += held;
      held = "";
      return out;
    }
  };

  return {
    feed: (chunk) => {
      held += chunk || "";
      return drain(false);
    },
    flush: () => drain(true),
  };
}
