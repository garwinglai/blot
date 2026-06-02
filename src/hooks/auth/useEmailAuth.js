import { useState } from "react";
import { createClient } from "@/services/database/client";
import { getAuthErrorMessage } from "@/lib/utils/authErrors";
import { safeRedirect } from "@/lib/utils/safeRedirect";

export function useEmailAuth() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const checkEmail = async (email) => {
    try {
      const res = await fetch("/api/account/check-email", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email }),
      });
      return await res.json(); // { exists, provider }
    } catch {
      return null;
    }
  };

  const signIn = async (email, password, next) => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (authError) throw authError;
      window.location.href = safeRedirect(next, "/home");
    } catch (err) {
      // Disambiguate invalid_credentials by checking email + provider
      if (err.code === "invalid_credentials" || err.message?.toLowerCase().includes("invalid login")) {
        const result = await checkEmail(email);
        if (!result) {
          setError(getAuthErrorMessage(err, "signin"));
        } else if (!result.exists) {
          setError(getAuthErrorMessage({ code: "email_not_found" }, "signin"));
        } else if (result.provider === "google") {
          setError(getAuthErrorMessage({ code: "oauth_user" }, "signin"));
        } else {
          setError(getAuthErrorMessage({ code: "wrong_password" }, "signin"));
        }
      } else {
        setError(getAuthErrorMessage(err, "signin"));
      }
      setLoading(false);
    }
  };

  const signUp = async (email, password, next) => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const callbackUrl = new URL("/auth/callback", window.location.origin);
      if (next) callbackUrl.searchParams.set("next", next);
      const { data, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: callbackUrl.toString(),
        },
      });
      if (authError) throw authError;

      // Check if user already exists (identities array empty)
      if (data.user?.identities?.length === 0) {
        throw { code: "email_exists" };
      }

      // Success - return to show confirmation message
      setLoading(false);
      return { needsConfirmation: true };
    } catch (err) {
      setError(getAuthErrorMessage(err, "signup"));
      setLoading(false);
    }
  };

  const resend = async (email) => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.resend({
        type: "signup",
        email,
      });
      if (authError) throw authError;
      setLoading(false);
      return { success: true };
    } catch (err) {
      setError(getAuthErrorMessage(err, "resend"));
      setLoading(false);
    }
  };

  const clearError = () => setError(null);

  return { signIn, signUp, resend, loading, error, clearError };
}
