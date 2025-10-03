"use client";

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useAuthRedirect } from "@/hooks/useAuthRedirect";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import Link from "next/link";
import { useRouter } from "next/navigation";

export default function ForgotPassword() {
  const [email, setEmail] = useState("");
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

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    // Client-side validation
    if (!email) {
      setError("Please enter your email address");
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
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/reset-password`,
      });

      if (error) {
        // Handle specific error codes and messages
        console.error("Password reset error:", error.code, error.message);

        // Handle by error code first (more reliable)
        switch (error.code) {
          case "over_email_send_rate_limit":
            setError(
              "Too many password reset requests. Please wait 60 seconds before trying again."
            );
            break;
          case "invalid_email":
            setError("Please enter a valid email address.");
            break;
          case "user_not_found":
            setError(
              "No account found with this email address. Please check your email or sign up for a new account."
            );
            break;
          case "email_not_confirmed":
            setError(
              "Please confirm your email address before resetting your password. Check your inbox for a confirmation email."
            );
            break;
          case "password_reset_not_allowed":
            setError(
              "Password reset is not available for this account. Please contact support."
            );
            break;
          case "signup_disabled":
            setError(
              "Account creation is currently disabled. Please contact support."
            );
            break;
          case "email_address_not_authorized":
            setError(
              "This email address is not authorized. Please contact support."
            );
            break;
          case "invalid_request":
            setError("Invalid request. Please refresh the page and try again.");
            break;
          case "network_error":
            setError(
              "Network error. Please check your internet connection and try again."
            );
            break;
          case "too_many_requests":
            setError(
              "Too many requests. Please wait a few minutes and try again."
            );
            break;
          case "email_rate_limit_exceeded":
            setError(
              "Email rate limit exceeded. Please wait before sending another request."
            );
            break;
          default:
            // Fallback to message-based handling for codes we haven't seen yet
            if (
              error.message.includes("rate limit") ||
              error.message.includes("too many")
            ) {
              setError(
                "Too many requests. Please wait a few minutes and try again."
              );
            } else if (error.message.includes("invalid email")) {
              setError("Please enter a valid email address.");
            } else if (error.message.includes("not found")) {
              setError("No account found with this email address.");
            } else if (
              error.message.includes("network") ||
              error.message.includes("timeout")
            ) {
              setError(
                "Network error. Please check your connection and try again."
              );
            } else if (error.message.includes("disabled")) {
              setError(
                "This feature is currently disabled. Please contact support."
              );
            } else {
              setError(
                `An error occurred: ${
                  error.message || "Please try again later."
                }`
              );
            }
        }
      } else {
        setMessage(
          "Password reset link sent! Please check your email for instructions to reset your password."
        );
        setEmail("");
      }
    } catch (err) {
      console.error("Unexpected error:", err);
      setError("An unexpected error occurred. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="bg-white p-8 rounded-lg shadow-md">
      <h1 className="text-2xl font-bold mb-2 text-center">Forgot Password</h1>
      <p className="text-sm text-gray-600 mb-6 text-center">
        Enter your email address and we&apos;ll send you a link to reset your
        password.
      </p>

      {error && (
        <div className="mb-4 p-3 bg-red-100 text-red-700 rounded">{error}</div>
      )}

      {message && (
        <div className="mb-4 p-3 bg-green-100 text-green-700 rounded">
          {message}
        </div>
      )}

      <form onSubmit={handleResetPassword} className="space-y-4">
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
            placeholder="you@example.com"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-500"
          />
        </div>

        <button
          type="submit"
          disabled={loading}
          className="w-full bg-blue-600 text-white py-2 rounded-md hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {loading ? "Sending..." : "Send Reset Link"}
        </button>
      </form>

      <div className="mt-6 text-center">
        <Link href="/sign-in" className="text-sm text-blue-600 hover:underline">
          ← Back to sign in
        </Link>
      </div>
    </div>
  );
}
