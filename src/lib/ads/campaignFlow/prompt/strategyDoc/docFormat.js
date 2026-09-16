/**
 * The pieces every section of the strategy document is written with. Pure.
 *
 * A section the chat draws as cards, bars or a timeline travels as a fenced block,
 * ```blot-<kind>, holding its data as JSON. Everything in it is worked out here, so the
 * chat only lays it out. Every other section is plain markdown.
 */
import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";
import { formatMoney } from "@/lib/utils/money";

/** A literal ``` in a value would close the fence early, so it travels escaped. */
export const fence = (kind, data) => `\`\`\`blot-${kind}\n${JSON.stringify(data).replace(/`/g, "\\u0060")}\n\`\`\``;

export const heading = (text) => `## ${text}`;

export const clean = (text) => (text == null ? "" : stripBannedFromText(String(text)).trim());

export const sentence = (text) => {
  const t = clean(text);
  if (!t) return "";
  const s = t[0].toUpperCase() + t.slice(1);
  return /[.!?]$/.test(s) ? s : `${s}.`;
};

export const moneyIn = (currency) => (cents) => (cents > 0 ? formatMoney(cents, currency) : null);

/** 5.7 stays 5.7, and 12500 reads as 12,500. */
export const count = (n) => (n == null ? null : n < 10 ? String(Math.round(n * 10) / 10) : Math.round(n).toLocaleString("en-US"));

export const plural = (noun, n) => (n === 1 ? noun : `${noun}s`);

export const host = (url) => {
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return null; }
};

/** Sections joined with a blank line, dropping any that had nothing to show. */
export const join = (...parts) => parts.filter(Boolean).join("\n\n");
