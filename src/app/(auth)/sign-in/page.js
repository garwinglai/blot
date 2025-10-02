"use client";

import { useState } from "react";
import { createClient } from "../../../utils/supabase/client";
import { useAuthRedirect } from "../../../hooks/useAuthRedirect";
import LoadingSpinner from "../../../components/LoadingSpinner";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";

export default function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const router = useRouter();
  const searchParams = useSearchParams();
  
  // Check authentication and redirect if needed
  const { isReady } = useAuthRedirect();

  // Show loading while checking authentication
  if (!isReady) {
    return <LoadingSpinner message="Checking authentication..." />;
  }

  const handleEmailSignIn = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);

    // Client-side validation
    if (!email || !password) {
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

    try {
      const supabase = createClient();
      const { data, error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        console.log("Auth error:", {
          code: error.code,
          message: error.message,
        });

        // Handle specific Supabase auth errors using error codes (recommended approach)
        switch (error.code) {
          case "invalid_credentials":
            setError(
              "Invalid email or password. Please check your credentials."
            );
            break;
          case "email_not_confirmed":
            setError(
              "Please verify your email address before signing in. Check your inbox for the confirmation link."
            );
            break;
          case "user_not_found":
            setError("Account not found. Please check your email or sign up.");
            break;
          case "over_request_rate_limit":
            setError(
              "Too many login attempts. Please wait a few minutes and try again."
            );
            break;
          case "over_email_send_rate_limit":
            setError(
              "Too many requests for this email. Please wait a few minutes and try again."
            );
            break;
          case "email_provider_disabled":
            setError(
              "Email sign-in is currently disabled. Please contact support."
            );
            break;
          case "signup_disabled":
            setError(
              "Account creation is currently disabled. Please contact support."
            );
            break;
          case "email_address_invalid":
            setError("Please enter a valid email address.");
            break;
          case "email_address_not_authorized":
            setError(
              "Email sending is not allowed for this address. Please contact support."
            );
            break;
          case "weak_password":
            setError("Password does not meet security requirements.");
            break;
          case "user_banned":
            setError(
              "Your account has been temporarily suspended. Please contact support."
            );
            break;
          case "session_expired":
            setError("Your session has expired. Please sign in again.");
            break;
          case "unexpected_failure":
            setError("An unexpected error occurred. Please try again later.");
            break;
          case "validation_failed":
            setError("Please check your email and password format.");
            break;
          default:
            // Fallback to message-based handling for any unmapped codes
            if (error.message) {
              if (error.message.includes("Invalid login credentials")) {
                setError("Email not found.");
              } else if (error.message.includes("Email not confirmed")) {
                setError(
                  "Please verify your email address before signing in. Check your inbox for the confirmation link."
                );
              } else if (error.message.includes("Too many requests")) {
                setError(
                  "Too many login attempts. Please wait a few minutes and try again."
                );
              } else {
                setError(error.message);
              }
            } else {
              setError("An error occurred during sign in. Please try again.");
            }
        }
        setLoading(false);
        return;
      }

      // Success - redirect to original destination or dashboard
      const redirectTo = searchParams.get("redirect") || "/dashboard";
      router.push(redirectTo);
      router.refresh();
    } catch (err) {
      console.error("Sign in error:", err);
      setError("An unexpected error occurred. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setError(null);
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
        setError("Failed to initiate Google sign in. Please try again.");
        console.error("Google OAuth error:", error);
      }
    } catch (err) {
      console.error("Google sign in error:", err);
      setError(
        "An error occurred with Google sign in. Please try again later."
      );
    }
  };

  return (
    <div className="bg-white p-8 rounded-lg shadow-md">
      <h1 className="text-2xl font-bold mb-6 text-center">Sign In</h1>

      {error && (
        <div className="mb-4 p-3 bg-red-100 text-red-700 rounded">{error}</div>
      )}

      <form onSubmit={handleEmailSignIn} className="space-y-4">
        <div>
          <label htmlFor="email" className="block text-sm font-medium mb-1">
            Email
          </label>
          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <div>
          <div className="flex items-center justify-between mb-1">
            <label htmlFor="password" className="block text-sm font-medium">
              Password
            </label>
            <Link
              href="/forgot-password"
              className="text-sm text-blue-600 hover:underline"
            >
              Forgot password?
            </Link>
          </div>
          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-blue-600 text-white py-2 rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? "Signing in..." : "Sign In"}
        </button>
      </form>

      <div className="mt-4">
        <div className="relative">
          <div className="absolute inset-0 flex items-center">
            <div className="w-full border-t border-gray-300"></div>
          </div>
          <div className="relative flex justify-center text-sm">
            <span className="px-2 bg-white text-gray-500">Or</span>
          </div>
        </div>

        <button
          onClick={handleGoogleSignIn}
          className="mt-4 w-full bg-white border border-gray-300 text-gray-700 py-2 rounded-md hover:bg-gray-50 flex items-center justify-center gap-2"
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
          Continue with Google
        </button>
      </div>

      <p className="mt-6 text-center text-sm text-gray-600">
        Don&apos;t have an account?{" "}
        <Link href="/sign-up" className="text-blue-600 hover:underline">
          Sign up
        </Link>
      </p>
    </div>
  );
}
