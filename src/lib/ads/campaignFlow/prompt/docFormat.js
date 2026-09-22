/**
 * The pieces a document Blot streams into chat is written with. Pure.
 *
 * Sections the chat has to draw itself travel as a fenced block, ```blot-<kind>, holding
 * their data as JSON (components/features/chat/StrategyDoc picks them up). Everything else
 * is plain markdown.
 *
 * ⚠️ ONE DOCUMENT USES THIS NOW: renderAdsDocument, and the only kind it emits is `ads`.
 * This file used to serve nine strategy-document sections as well, all of which stopped
 * rendering in f29fa864 when the build became one pass and were deleted rather than left
 * to look live. The helpers only those sections used went with them — `label`, `para`,
 * `count`, `article`, `host`, `moneyIn`, and `lowerFirst` with its NAMES guard (which
 * exists because a live document once read "if meta spends under $35"). Any prose section
 * built here again should take them back out of git rather than be written afresh.
 */
import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";

/** A literal ``` in a value would close the fence early, so it travels escaped. */
export const fence = (kind, data) => `\`\`\`blot-${kind}\n${JSON.stringify(data).replace(/`/g, "\\u0060")}\n\`\`\``;

export const clean = (text) => (text == null ? "" : stripBannedFromText(String(text)).trim());

export const sentence = (text) => {
  const t = clean(text);
  if (!t) return "";
  const s = t[0].toUpperCase() + t.slice(1);
  return /[.!?]$/.test(s) ? s : `${s}.`;
};

export const plural = (noun, n) => (n === 1 ? noun : `${noun}s`);

/** Parts joined with a blank line, dropping any that had nothing to show. */
export const join = (...parts) => parts.filter(Boolean).join("\n\n");
