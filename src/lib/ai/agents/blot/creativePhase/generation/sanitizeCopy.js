/**
 * Sanitize generated ad copy — strips "AI punctuation" from every copy field
 * AFTER the model returns it.
 *
 * Why deterministic, not a prompt rule: the prompt's slop blocklist already
 * forbids em dashes and semicolons, and the model ignores it ~75% of the time
 * (observed: 6 of 8 ads in a cohort still shipped em dashes). Punctuation is a
 * mechanical transform, not a judgment call, so per the "deterministic over AI"
 * principle we enforce it in code.
 *
 * Single source of truth: the actual transform is stripBannedFromText in
 * voicePrimitives.js — the SAME function the chat-prose finalizer
 * (stripXmlFromContent) and the deterministic preamble path use. Ad copy is
 * just another surface that routes through it, so Blot's punctuation reads
 * identically everywhere. This module only owns the ad-shape mapping (which
 * fields to clean), not the rule.
 */

import { stripBannedFromText } from "@/lib/ai/shared/voicePrimitives";

/**
 * Every text field on a generated ad, in the order the model writes them.
 *
 * ⚠️ A NEW COPY FIELD THAT IS NOT LISTED HERE SHIPS WITH EM DASHES. The
 * alternates arrived 2026-08-19 and did exactly that on their first live run:
 * "Start free — 3,000 credits" went out while the lead body beside it was
 * clean, because this module named its fields one at a time. Anything an
 * advertiser can read has to be in this list.
 */
const TEXT_FIELDS = ["primary_text", "headline", "description"];
const TEXT_ARRAY_FIELDS = ["primary_text_alternates", "headline_alternates"];

/**
 * Apply the canonical banned-char strip to every copy field on a generated ad,
 * in place. Leaves cta / sources / slot names alone. Returns the same object.
 */
export function sanitizeGeneratedAd(ad) {
  if (!ad || typeof ad !== "object") return ad;
  for (const f of TEXT_FIELDS) {
    if (typeof ad[f] === "string") ad[f] = stripBannedFromText(ad[f]);
  }
  for (const f of TEXT_ARRAY_FIELDS) {
    if (Array.isArray(ad[f])) {
      ad[f] = ad[f].map((t) => (typeof t === "string" ? stripBannedFromText(t) : t));
    }
  }
  if (Array.isArray(ad.primary_text_breakdown)) {
    for (const slot of ad.primary_text_breakdown) {
      if (slot && typeof slot.text === "string") slot.text = stripBannedFromText(slot.text);
    }
  }
  return ad;
}
