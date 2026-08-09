"use client";

import { createClient } from "@/services/database/client";

// Flipped the instant a sign-out starts, and read by SessionWatcher so the
// SIGNED_OUT event it hears is understood as deliberate — otherwise a user who
// just clicked "Sign out" would be told their session expired.
let deliberate = false;

export function isDeliberateSignOut() {
  return deliberate;
}

/**
 * Signs the user out and returns them to the landing page.
 *
 * The exit is a full document load rather than a client navigation on purpose:
 * it drops every SWR cache, context, and in-memory draft still holding the
 * previous user's data instead of carrying it into whoever signs in next.
 */
export async function signOutUser() {
  deliberate = true;
  try {
    await createClient().auth.signOut();
  } catch (err) {
    // The local session is cleared either way, and stranding someone on a
    // half-signed-out screen is worse than leaving. Fall through to the reload,
    // where middleware has the final say on whether a session survived.
    console.error("Sign out error:", err);
  }
  window.location.href = "/";
}
