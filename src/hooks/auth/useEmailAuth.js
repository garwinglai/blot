import { useState } from "react";
import { createClient } from "@/services/database/client";
import { getAuthErrorMessage } from "@/lib/utils/authErrors";

export function useEmailAuth() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const signIn = async (email, password) => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithPassword({
        email,
        password,
      });
      if (authError) throw authError;
      // Redirect to home
      window.location.href = "/home";
    } catch (err) {
      setError(getAuthErrorMessage(err, "signin"));
      setLoading(false);
    }
  };

  const signUp = async (email, password) => {
    setLoading(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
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
      return { needsConfirmation: false };
    }
  };

  const clearError = () => setError(null);

  return { signIn, signUp, loading, error, clearError };
}
