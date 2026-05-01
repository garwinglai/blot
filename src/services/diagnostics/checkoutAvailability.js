/**
 * v5 Phase F — checkout_friction stack: checkout URL availability.
 *
 * Master §17: "checkout_friction stack — HEAD on checkout URL when known."
 *
 * Thin wrapper over urlAvailability.check. Returns a "skipped" status when
 * checkoutUrl is unknown (most plans don't store it explicitly — Shopify's
 * canonical /checkout path is inferred at the call site).
 *
 * Source: BLOT-V5-ARCHITECTURE.md §17 | confidence: HIGH.
 */

import { check as checkUrl } from "./urlAvailability";

export async function check(checkoutUrl) {
  if (!checkoutUrl) return { status: "skipped", reason: "no_checkout_url" };
  return checkUrl(checkoutUrl);
}
