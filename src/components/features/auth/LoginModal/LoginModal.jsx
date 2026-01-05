"use client";

import { GoogleIcon, AnimatedBorder, Modal, ErrorMessage } from "@/components/ui";
import { useGoogleAuth } from "@/hooks";

export default function LoginModal({ isOpen, onClose }) {
  const {
    signInWithGoogle,
    loading: googleLoading,
    error: googleError,
  } = useGoogleAuth();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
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

      {/* Google OAuth - with animated border */}
      <div className="relative">
        <AnimatedBorder />
        <button
          onClick={signInWithGoogle}
          disabled={googleLoading}
          className="relative w-full flex items-center justify-center gap-3 px-4 py-3 rounded-md hover:bg-ink/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <GoogleIcon className="w-5 h-5" />
          <span className="text-sm font-medium text-ink">
            {googleLoading ? "Loading..." : "Continue with Google"}
          </span>
        </button>
      </div>

      {/* Error display */}
      <ErrorMessage message={googleError} className="mt-4 text-center" />
    </Modal>
  );
}
