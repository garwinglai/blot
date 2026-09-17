/**
 * The pieces every section of the strategy document is written with. Pure.
 *
 * The document reads as a brief: no cards and no tables, so the only sections the chat
 * draws itself are the ones type can't carry. Those travel as a fenced block,
 * ```blot-<kind>, holding their data as JSON. Everything else is plain markdown under a
 * section label.
 */
import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";
import { formatMoney } from "@/lib/utils/money";

/** A literal ``` in a value would close the fence early, so it travels escaped. */
export const fence = (kind, data) => `\`\`\`blot-${kind}\n${JSON.stringify(data).replace(/`/g, "\\u0060")}\n\`\`\``;

/** A section's name, set as an eyebrow on a hairline rule rather than a heading. */
export const label = (text) => fence("label", { text });

export const clean = (text) => (text == null ? "" : stripBannedFromText(String(text)).trim());

export const sentence = (text) => {
  const t = clean(text);
  if (!t) return "";
  const s = t[0].toUpperCase() + t.slice(1);
  return /[.!?]$/.test(s) ? s : `${s}.`;
};

/**
 * A clause set mid-sentence: "An ad is rejected" reads as "if an ad is rejected".
 *
 * ⚠️ Names keep their capital. Live 2026-09-17 it read "if meta spends under $35",
 * because the test was only whether the second letter was lowercase, which it is in Meta.
 * An inner capital (CPM) already guarded itself; a plain name did not.
 */
const NAMES = /^(Meta|Facebook|Instagram|Blot|Advantage|Reels|Stories|Shopify|Google|iOS|Android)\b/;
export const lowerFirst = (text) => {
  const t = clean(text).replace(/[.]$/, "");
  if (t.length < 2 || NAMES.test(t)) return t;
  return t[1] === t[1].toLowerCase() ? t[0].toLowerCase() + t.slice(1) : t;
};

export const moneyIn = (currency) => (cents) => (cents > 0 ? formatMoney(cents, currency) : null);

/** 5.7 stays 5.7, and 12500 reads as 12,500. */
export const count = (n) => (n == null ? null : n < 10 ? String(Math.round(n * 10) / 10) : Math.round(n).toLocaleString("en-US"));

export const plural = (noun, n) => (n === 1 ? noun : `${noun}s`);

/** "an angle", "a lead". */
export const article = (word) => (/^[aeiou]/i.test(String(word || "")) ? "an" : "a");

export const host = (url) => {
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return null; }
};

/** Parts joined with a blank line, dropping any that had nothing to show. */
export const join = (...parts) => parts.filter(Boolean).join("\n\n");

/** Sentences joined into one paragraph, dropping the empty ones. */
export const para = (...parts) => parts.map((p) => sentence(p)).filter(Boolean).join(" ");
