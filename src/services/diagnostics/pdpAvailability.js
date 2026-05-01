/**
 * v5 Phase F — atc_failure stack: PDP availability.
 *
 * Master §17: "atc_failure stack — HEAD on PDP URL."
 *
 * Thin wrapper over urlAvailability.check — keeps the diagnostic stack
 * names aligned to master spec so call sites read symmetrically:
 *   D2 urlAvailability.check(lpUrl)        for lp_failure
 *   pdpAvailability.check(pdpUrl)          for atc_failure
 *   checkoutAvailability.check(checkoutUrl) for checkout_friction
 *
 * Source: BLOT-V5-ARCHITECTURE.md §17 | confidence: HIGH.
 */

import { check as checkUrl } from "./urlAvailability";

export async function check(pdpUrl) {
  return checkUrl(pdpUrl);
}
