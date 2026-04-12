import { useState } from "react";
import { createClient } from "@/services/database/client";

export function useGoogleAuth() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const signInWithGoogle = async () => {
    setLoading(true);
    setError(null);

    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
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
