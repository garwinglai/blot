"use client";

import { useState } from "react";
import { GoogleIcon, AnimatedBorder, Modal, ErrorMessage, Input } from "@/components/ui";
import { useGoogleAuth, useEmailAuth } from "@/hooks";

export default function LoginModal({ isOpen, onClose }) {
  const {
    signInWithGoogle,
    loading: googleLoading,
    error: googleError,
  } = useGoogleAuth();

  const {
    signIn,
    loading: emailLoading,
    error: emailError,
    clearError: clearEmailError,
  } = useEmailAuth();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const handleEmailSubmit = (e) => {
    e.preventDefault();
    if (!email || !password) return;
    signIn(email, password);
  };

  const handleClose = () => {
    setEmail("");
    setPassword("");
    clearEmailError();
    onClose();
  };

  const isLoading = googleLoading || emailLoading;

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title="Early Tester Login"
      showCloseButton
      darkBackdrop
      maxWidth="max-w-sm"
    >
      {/* Description */}
      <p className="text-sm text-slate mb-6">
        Wow you found this!
        <br />
        <br />
        If you aren't a Blot Early Tester, this won't work, but make sure to join the waitlist and you'll have access soon.
      </p>

      {/* Email / Password form */}
      <form onSubmit={handleEmailSubmit} className="space-y-3 mb-4">
        <Input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          disabled={isLoading}
          autoComplete="email"
        />
        <Input
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          disabled={isLoading}
          autoComplete="current-password"
        />
        <button
          type="submit"
          disabled={isLoading || !email || !password}
          className="w-full px-4 py-2.5 rounded-md bg-ink text-paper text-sm font-medium hover:bg-ink/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {emailLoading ? "Signing in..." : "Sign in"}
        </button>
      </form>

      {/* Error display for email auth */}
      <ErrorMessage message={emailError} className="mb-4 text-center" />

      {/* Divider */}
      <div className="flex items-center gap-3 mb-4">
        <div className="flex-1 h-px bg-silver/50" />
        <span className="text-xs text-slate/60">or</span>
        <div className="flex-1 h-px bg-silver/50" />
      </div>

      {/* Google OAuth - with animated border */}
      <div className="relative">
        <AnimatedBorder />
        <button
          onClick={signInWithGoogle}
          disabled={isLoading}
          className="relative w-full flex items-center justify-center gap-3 px-4 py-3 rounded-md hover:bg-ink/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <GoogleIcon className="w-5 h-5" />
          <span className="text-sm font-medium text-ink">
            {googleLoading ? "Loading..." : "Continue with Google"}
          </span>
        </button>
      </div>

      {/* Error display for Google auth */}
      <ErrorMessage message={googleError} className="mt-4 text-center" />
    </Modal>
  );
}
