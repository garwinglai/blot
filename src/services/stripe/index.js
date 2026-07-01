/**
 * Stripe client (lazy). Server-only. Throws a clear error if the secret key
 * isn't configured so callers can return a "billing not configured" response
 * instead of crashing.
 */

import Stripe from "stripe";

let _stripe = null;

export function getStripe() {
  if (!_stripe) {
    if (!process.env.STRIPE_SECRET_KEY) {
      throw new Error("STRIPE_SECRET_KEY is not set");
    }
    _stripe = new Stripe(process.env.STRIPE_SECRET_KEY);
  }
  return _stripe;
}
