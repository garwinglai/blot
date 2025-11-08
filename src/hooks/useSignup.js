import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { validateSignupForm } from "@/utils/auth/validation";
import { getAuthErrorMessage } from "@/utils/auth/errorHandler";

export function useSignup() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const router = useRouter();

  const handleEmailSignup = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    const validationError = validateSignupForm(email, password, confirmPassword);
    if (validationError) {
      setError(validationError);
      setLoading(false);
      return;
    }

    try {
      const supabase = createClient();
      const { data, error: authError } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (authError) {
        setError(getAuthErrorMessage(authError, "signup"));
        setLoading(false);
        return;
      }

      // Check if email confirmation is required
      if (data?.user?.identities?.length === 0) {
        setError("An account with this email already exists. Please log in instead.");
        setLoading(false);
        return;
      }

      setMessage(
        "Sign up successful! Please check your email to confirm your account before logging in."
      );
      setEmail("");
      setPassword("");
      setConfirmPassword("");
    } catch (err) {
      console.error("Sign up error:", err);
      setError("An unexpected error occurred. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignup = async () => {
    setError(null);
    setMessage(null);
    try {
      const supabase = createClient();
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            access_type: "offline",
            prompt: "consent",
          },
        },
      });

      if (authError) {
        setError("Failed to initiate Google sign up. Please try again.");
        console.error("Google OAuth error:", authError);
      }
    } catch (err) {
      console.error("Google sign up error:", err);
      setError("An error occurred with Google sign up. Please try again later.");
    }
  };

  return {
    email,
    setEmail,
    password,
    setPassword,
    confirmPassword,
    setConfirmPassword,
    loading,
    error,
    message,
    handleEmailSignup,
    handleGoogleSignup,
  };
}
