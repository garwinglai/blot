"use client";

import { useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { Input, GoogleIcon, AnimatedBorder, Divider } from "@/components/ui";
import { useGoogleAuth, useEmailAuth } from "@/hooks";
import {
  validateEmail,
  validatePassword,
  validatePasswordMatch,
} from "@/lib/utils";

export default function LoginModal({ isOpen, onClose }) {
  const [mode, setMode] = useState("signin"); // "signin" | "signup"
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [fieldErrors, setFieldErrors] = useState({});
  const [showConfirmation, setShowConfirmation] = useState(false);

  const {
    signInWithGoogle,
    loading: googleLoading,
    error: googleError,
  } = useGoogleAuth();
  const {
    signIn,
    signUp,
    loading: emailLoading,
    error: emailError,
    clearError,
  } = useEmailAuth();

  const loading = googleLoading || emailLoading;
  const error = googleError || emailError;

  const resetForm = () => {
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setFieldErrors({});
    clearError();
  };

  const toggleMode = () => {
    setMode(mode === "signin" ? "signup" : "signin");
    resetForm();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();

    // Validate
    const errors = {};
    errors.email = validateEmail(email);
    errors.password = validatePassword(password, mode === "signup");
    if (mode === "signup") {
      errors.confirmPassword = validatePasswordMatch(password, confirmPassword);
    }

    // Filter out null errors
    const activeErrors = Object.fromEntries(
      Object.entries(errors).filter(([, v]) => v)
    );

    if (Object.keys(activeErrors).length > 0) {
      setFieldErrors(activeErrors);
      return;
    }

    setFieldErrors({});

    if (mode === "signin") {
      await signIn(email, password);
    } else {
      const result = await signUp(email, password);
      if (result?.needsConfirmation) {
        setShowConfirmation(true);
      }
    }
  };

  if (!isOpen) return null;

  // Success state after signup
  if (showConfirmation) {
    return (
      <div className="fixed inset-0 bg-ink/60 flex items-center justify-center z-[100] p-4">
        <div className="bg-paper rounded-lg w-full max-w-sm p-8 shadow-xl">
          <h2 className="text-xl font-semibold text-ink mb-2 text-center">
            Check your email
          </h2>
          <p className="text-slate mb-6 text-center">
            We sent a confirmation link to <strong>{email}</strong>. Click the
            link to activate your account.
          </p>
          <div className="flex justify-center">
            <button
              onClick={onClose}
              className="px-6 py-2 border border-silver rounded-md text-ink font-medium hover:bg-grape hover:text-paper hover:border-grape transition-colors"
            >
              Got it
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 bg-ink/60 flex items-center justify-center z-[100] p-4">
      <div className="bg-paper rounded-lg w-full max-w-sm p-8 relative shadow-xl">
        {/* Close button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-1.5 hover:bg-ink/5 rounded-md transition-colors"
          aria-label="Close modal"
        >
          <XMarkIcon className="w-5 h-5 text-slate" />
        </button>

        {/* Header - branded with mode toggle */}
        <div className="mb-6">
          <h2 className="text-xl font-semibold text-ink mb-1">
            {mode === "signin" ? "Sign in" : "Sign up"}
          </h2>
          <p className="text-sm text-slate">
            {mode === "signin" ? (
              <>
                New to Blot?{" "}
                <button
                  type="button"
                  onClick={toggleMode}
                  className="text-plum font-medium hover:underline"
                >
                  Sign up →
                </button>
              </>
            ) : (
              <>
                Already have one?{" "}
                <button
                  type="button"
                  onClick={toggleMode}
                  className="text-plum font-medium hover:underline"
                >
                  Sign in →
                </button>
              </>
            )}
          </p>
        </div>

        {/* Google OAuth - with animated border */}
        <div className="relative">
          <AnimatedBorder />
          <button
            onClick={signInWithGoogle}
            disabled={loading}
            className="relative w-full flex items-center justify-center gap-3 px-4 py-3 rounded-md hover:bg-ink/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <GoogleIcon className="w-5 h-5" />
            <span className="text-sm font-medium text-ink">
              {googleLoading ? "Loading..." : "Continue with Google"}
            </span>
          </button>
        </div>

        <Divider />

        {/* Email/Password Form */}
        <form onSubmit={handleSubmit} className="space-y-4">
          <Input
            label="Email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            error={fieldErrors.email}
            disabled={loading}
          />
          <div>
            <Input
              label="Password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={fieldErrors.password}
              disabled={loading}
            />
            {mode === "signup" && (
              <p className="text-xs text-slate mt-1">
                At least 8 characters with letters and numbers
              </p>
            )}
          </div>
          {mode === "signup" && (
            <Input
              label="Confirm password"
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              error={fieldErrors.confirmPassword}
              disabled={loading}
            />
          )}

          {/* Centered submit button - ink text, grape bg on hover */}
          <div className="flex justify-center pt-3">
            <button
              type="submit"
              disabled={loading}
              className="px-6 py-2 text-sm border border-silver rounded-md text-slate font-medium hover:bg-grape hover:text-paper hover:border-grape transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {emailLoading ? "Loading..." : mode === "signin" ? "Sign in" : "Create account"}
            </button>
          </div>
        </form>

        {/* Error display */}
        {error && (
          <p className="text-sm text-red-500 mt-4 text-center">{error}</p>
        )}
      </div>
    </div>
  );
}
