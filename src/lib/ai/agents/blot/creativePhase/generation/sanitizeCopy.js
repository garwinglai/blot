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
 * Apply the canonical banned-char strip to every copy field on a generated ad
 * in place: primary_text, headline, description, and each
 * primary_text_breakdown slot's text. Leaves cta / sources / slot names alone.
 * Returns the same object.
 */
export function sanitizeGeneratedAd(ad) {
  if (!ad || typeof ad !== "object") return ad;
  if (typeof ad.primary_text === "string") ad.primary_text = stripBannedFromText(ad.primary_text);
  if (typeof ad.headline === "string") ad.headline = stripBannedFromText(ad.headline);
  if (typeof ad.description === "string") ad.description = stripBannedFromText(ad.description);
  if (Array.isArray(ad.primary_text_breakdown)) {
    for (const slot of ad.primary_text_breakdown) {
      if (slot && typeof slot.text === "string") slot.text = stripBannedFromText(slot.text);
    }
  }
  return ad;
}
