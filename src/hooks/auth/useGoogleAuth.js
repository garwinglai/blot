import { useState } from "react";
import { createClient } from "@/services/database/client";

export function useGoogleAuth() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  /**
   * @param {string} [next] validated destination to land on after the callback
   * @param {{ mode?: "login", from?: string }} [options]
   *
   * ⚠️ `mode: "login"` IS THE ONLY THING SEPARATING SIGN-IN FROM SIGN-UP HERE.
   * Google's OAuth has no "existing accounts only" switch — `signInWithOAuth`
   * creates the account when there isn't one, so without this flag the Log in
   * button silently signs a stranger up and drops them into the product with no
   * onboarding. The flag rides through Google on the callback URL and
   * /auth/callback rolls the account back when it turns out to be brand new.
   * See lib/auth/rejectNewOAuthLogin.js.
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
      if (options.mode === "login") callbackUrl.searchParams.set("mode", "login");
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
