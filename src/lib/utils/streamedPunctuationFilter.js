/**
 * Streaming twin of stripBannedFromText (voicePrimitives.js), the cleaner the saved reply goes
 * through.
 *
 * ⚠️ THE LIVE STREAM SHOWED WHAT THE SAVED REPLY DOES NOT (live test 2026-10-02): "pick from —
 * let me know" streamed with its em dash, and only a reload showed "pick from. Let me know".
 *
 * A dash cannot be cleaned on its own: what replaces it depends on what follows (a sentence break
 * and a capital, a colon into a question, brackets around an aside closed by a second dash). So a
 * paragraph is released up to its first dash or semicolon, and the rest of it once the paragraph
 * ends. What is sent is always the cleaned text so far, so the stream ends as the saved reply does.
 */
import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";

const HOLD = /[—;]/;

/** @returns {{feed: (chunk: string) => string, flush: () => string}} */
export function createStreamedPunctuationFilter(clean = stripBannedFromText) {
  let raw = "";
  let sent = "";
  // Never take back what is already on screen: a cleaned text that no longer starts with it
  // waits for the flush.
  const release = (text) => {
    const next = clean(text) || "";
    if (!next.startsWith(sent)) return "";
    const out = next.slice(sent.length);
    sent = next;
    return out;
  };
  return {
    feed(chunk) {
      raw += chunk || "";
      const paragraph = raw.lastIndexOf("\n") + 1;
      const at = raw.slice(paragraph).search(HOLD);
      return release(at === -1 ? raw : raw.slice(0, paragraph + at));
    },
    flush() {
      const last = clean(raw) || "";
      const out = last.startsWith(sent) ? last.slice(sent.length) : last.slice(Math.min(sent.length, last.length));
      sent = last;
      return out;
    },
  };
}
