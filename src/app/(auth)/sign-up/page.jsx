"use client";

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useAuthRedirect } from "@/hooks/useAuthRedirect";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";

export default function SignUp() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [message, setMessage] = useState(null);
  const router = useRouter();

  // Check authentication and redirect if needed
  const { isReady } = useAuthRedirect();

  // Show loading while checking authentication
  if (!isReady) {
    return <LoadingSpinner message="Checking authentication..." />;
  }

  const handleEmailSignUp = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    // Client-side validation
    if (!email || !password || !confirmPassword) {
      setError("Please fill in all fields");
      setLoading(false);
      return;
    }

    // Email format validation
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email)) {
      setError("Please enter a valid email address");
      setLoading(false);
      return;
    }

    // Password strength validation
    if (password.length < 8) {
      setError("Password must be at least 8 characters long");
      setLoading(false);
      return;
    }

    // Check for password complexity (at least one number and one letter)
    const hasNumber = /\d/.test(password);
    const hasLetter = /[a-zA-Z]/.test(password);
    if (!hasNumber || !hasLetter) {
      setError("Password must contain both letters and numbers");
      setLoading(false);
      return;
    }

    // Password match validation
    if (password !== confirmPassword) {
      setError("Passwords do not match");
      setLoading(false);
      return;
    }

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          emailRedirectTo: `${window.location.origin}/auth/callback`,
        },
      });

      if (error) {
        console.log("Auth error:", {
          code: error.code,
          message: error.message,
        });

        // Handle specific Supabase auth errors using error codes (recommended approach)
        switch (error.code) {
          case "email_exists":
            setError(
              "An account with this email already exists. Please sign in instead."
            );
            break;
          case "user_already_exists":
            setError(
              "An account with this email already exists. Please sign in instead."
            );
            break;
          case "weak_password":
            setError("Password does not meet security requirements.");
            break;
          case "email_address_invalid":
            setError("Please enter a valid email address.");
            break;
          case "email_address_not_authorized":
            setError(
              "Email sending is not allowed for this address. Please contact support."
            );
            break;
          case "over_request_rate_limit":
            setError(
              "Too many sign up attempts. Please wait a few minutes and try again."
            );
            break;
          case "over_email_send_rate_limit":
            setError(
              "Too many requests for this email. Please wait a few minutes and try again."
            );
            break;
          case "email_provider_disabled":
            setError(
              "Email sign-up is currently disabled. Please contact support."
            );
            break;
          case "signup_disabled":
            setError(
              "Account creation is currently disabled. Please contact support."
            );
            break;
          case "validation_failed":
            setError("Please check your email and password format.");
            break;
          case "unexpected_failure":
            setError("An unexpected error occurred. Please try again later.");
            break;
          default:
            // Fallback to message-based handling for any unmapped codes
            if (error.message) {
              if (
                error.message.includes("already registered") ||
                error.message.includes("already exists")
              ) {
                setError(
                  "An account with this email already exists. Please sign in instead."
                );
              } else if (
                error.message.includes("Password should be at least")
              ) {
                setError("Password must be at least 8 characters long");
              } else if (error.message.includes("Unable to validate email")) {
                setError("Please enter a valid email address");
              } else if (error.message.includes("Too many requests")) {
                setError(
                  "Too many sign up attempts. Please wait a few minutes and try again."
                );
              } else {
                setError(error.message);
              }
            } else {
              setError("An error occurred during sign up. Please try again.");
            }
        }
        setLoading(false);
        return;
      }

      // Check if email confirmation is required
      if (data?.user?.identities?.length === 0) {
        setError(
          "An account with this email already exists. Please sign in instead."
        );
        setLoading(false);
        return;
      }

      setMessage(
        "Sign up successful! Please check your email to confirm your account before signing in."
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

  const handleGoogleSignUp = async () => {
    setError(null);
    setMessage(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: `${window.location.origin}/auth/callback`,
          queryParams: {
            access_type: "offline",
            prompt: "consent",
          },
        },
      });

      if (error) {
        setError("Failed to initiate Google sign up. Please try again.");
        console.error("Google OAuth error:", error);
      }
    } catch (err) {
      console.error("Google sign up error:", err);
      setError(
        "An error occurred with Google sign up. Please try again later."
      );
    }
  };

  return (
    <div className="h-screen bg-bg-light overflow-hidden">
      {/* Navigation */}
      <nav className="fixed top-0 left-0 right-0 z-50 bg-bg-dark">
        <div className="max-w-6xl mx-auto px-6 py-3 flex items-center justify-between">
          <Link href="/">
            <Image
              src="/logo/lumi_secondary_logo_and_wordmark.png"
              alt="Lumi"
              width={70}
              height={70}
              priority
            />
          </Link>
          <div className="flex items-center gap-6">
            <Link
              href="/sign-in"
              className="text-xs font-light text-neutral-light hover:text-white transition-colors duration-300"
            >
              Sign in
            </Link>
          </div>
        </div>
      </nav>

      {/* Main Content */}
      <div className="h-full pt-24 px-6 flex items-center justify-center bg-bg-light overflow-y-auto">
        <div className="w-full max-w-md py-8">
          <div className="bg-bg-light border-2 border-bg-dark rounded-xl p-8">
            <h1 className="text-2xl font-medium text-bg-dark mb-6">Sign Up</h1>

            {error && (
              <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-700 rounded-xl text-sm">
                {error}
              </div>
            )}

            {message && (
              <div className="mb-4 p-3 bg-green-50 border border-green-200 text-green-700 rounded-xl text-sm">
                {message}
              </div>
            )}

            <form onSubmit={handleEmailSignUp} className="space-y-4">
              <div>
                <label htmlFor="email" className="block text-sm font-light text-bg-dark mb-2">
                  Email
                </label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  className="w-full px-4 py-3 bg-bg-light border-2 border-neutral-dark/20 rounded-xl text-bg-dark focus:outline-none focus:border-bg-dark transition-colors"
                />
              </div>

              <div>
                <label htmlFor="password" className="block text-sm font-light text-bg-dark mb-2">
                  Password
                </label>
                <input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  className="w-full px-4 py-3 bg-bg-light border-2 border-neutral-dark/20 rounded-xl text-bg-dark focus:outline-none focus:border-bg-dark transition-colors"
                />
                <p className="mt-2 text-xs text-neutral-dark font-light">
                  Must be at least 8 characters with letters and numbers
                </p>
              </div>

              <div>
                <label
                  htmlFor="confirmPassword"
                  className="block text-sm font-light text-bg-dark mb-2"
                >
                  Confirm Password
                </label>
                <input
                  id="confirmPassword"
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  minLength={8}
                  className="w-full px-4 py-3 bg-bg-light border-2 border-neutral-dark/20 rounded-xl text-bg-dark focus:outline-none focus:border-bg-dark transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-bg-dark text-bg-light py-3 rounded-xl font-medium hover:bg-bg-dark/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all"
              >
                {loading ? "Signing up..." : "Sign Up"}
              </button>
            </form>

            <div className="mt-6">
              <div className="relative">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-neutral-dark/20"></div>
                </div>
                <div className="relative flex justify-center text-sm">
                  <span className="px-2 bg-bg-light text-neutral-dark font-light">Or</span>
                </div>
              </div>

              <button
                onClick={handleGoogleSignUp}
                className="mt-6 w-full bg-bg-light border-2 border-neutral-dark/20 text-bg-dark py-3 rounded-xl hover:border-bg-dark flex items-center justify-center gap-2 transition-colors"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span className="font-light">Continue with Google</span>
              </button>
            </div>

            <p className="mt-6 text-center text-sm text-neutral-dark font-light">
              Already have an account?{" "}
              <Link href="/sign-in" className="text-bg-dark hover:underline font-medium">
                Sign in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
