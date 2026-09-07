import { useState } from "react";
import { createClient } from "@/services/database/client";

export function useGoogleAuth() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  /**
   * @param {string} [next] validated destination to land on after the callback
   * @param {{ mode?: "login"|"signup", from?: string }} [options]
   *
   * ⚠️ `mode` IS THE ONLY THING SEPARATING SIGN-IN FROM SIGN-UP HERE. Google's
   * OAuth is sign-in-or-sign-up with no switch either way — `signInWithOAuth`
   * creates the account when there isn't one and silently signs into it when
   * there is — so the button's promise has to be carried to the server and kept
   * there. The flag rides through Google on the callback URL:
   *
   *   "login"  — refuse and roll back an account this just created, so the Log
   *              in button cannot sign a stranger up (rejectNewOAuthLogin).
   *   "signup" — refuse an account that already existed, so the Sign up button
   *              cannot silently return a customer to their existing account
   *              and let the lead claim overwrite it (rejectExistingOAuthSignup).
   *
   * ⚠️ NO MODE MEANS NO GUARD, which is why passing one is not optional on any
   * surface that calls itself sign-up or log-in. An unflagged call is the old
   * behaviour: whatever Google decides, with nobody checking.
   *
   * ⚠️ `from` IS WHERE THE MODAL WAS OPENED, WHICH IS NOT `next`. `next` is
   * where a SUCCESSFUL login lands. A REFUSED one has to go back to the page the
   * reader was on, and those are different places: log in from /start with no
   * account and `next` is empty, so the refusal fell through to the landing page
   * and threw away the onboarding they were halfway into. Reusing `next` for
   * both would send successful logins to /start too.
   */
  const signInWithGoogle = async (next, options = {}) => {
    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      if (typeof next === "string" && next) callbackUrl.searchParams.set("next", next);
      if (options.mode === "login" || options.mode === "signup") {
        callbackUrl.searchParams.set("mode", options.mode);
      }
      if (options.from) callbackUrl.searchParams.set("from", options.from);
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: callbackUrl.toString(),
          queryParams: { prompt: "select_account" },
        },
      });

      if (authError) throw authError;
    } catch (err) {
      console.error("Google sign in error:", err);
      setError("Failed to sign in. Please try again.");
      setLoading(false);
    }
  };

  return { signInWithGoogle, loading, error };
}
