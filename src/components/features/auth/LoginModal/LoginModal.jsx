"use client";

import { useState } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";
import { Input } from "@/components/ui";
import { useGoogleAuth, useEmailAuth } from "@/hooks";
import {
  validateEmail,
  validatePassword,
  validatePasswordMatch,
} from "@/lib/utils";

function GoogleIcon({ className }) {
  return (
    <svg className={className} viewBox="0 0 24 24">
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
  );
}

function Divider() {
  return (
    <div className="flex items-center gap-4 my-6">
      <div className="flex-1 h-px bg-silver/30" />
      <span className="text-xs text-slate/70">or</span>
      <div className="flex-1 h-px bg-silver/30" />
    </div>
  );
}

// Animated border edges for the Google button (same pattern as FAQ/FoundersNote)
const BUTTON_BORDER_EDGES = [
  { position: "top-0 left-0 right-0 h-px", animation: "animate-faq-shimmer", delay: 0, duration: 5 },
  { position: "top-0 right-0 bottom-0 w-px", animation: "animate-faq-shimmer-vertical", delay: 1.2, duration: 6 },
  { position: "bottom-0 left-0 right-0 h-px", animation: "animate-faq-shimmer-reverse", delay: 2.4, duration: 4 },
  { position: "top-0 left-0 bottom-0 w-px", animation: "animate-faq-shimmer-vertical-reverse", delay: 3.6, duration: 5 },
];

function AnimatedButtonBorder() {
  return (
    <div className="absolute inset-0 rounded-md overflow-hidden pointer-events-none">
      <div className="absolute inset-0 border border-grape/40 rounded-md" />
      {BUTTON_BORDER_EDGES.map((edge, i) => (
        <div key={i} className={`absolute ${edge.position} bg-grape/40 overflow-hidden`}>
          <div
            className={`absolute inset-0 bg-apricot ${edge.animation}`}
            style={{ animationDelay: `${edge.delay}s`, animationDuration: `${edge.duration}s` }}
          />
        </div>
      ))}
    </div>
  );
}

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
          <AnimatedButtonBorder />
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
