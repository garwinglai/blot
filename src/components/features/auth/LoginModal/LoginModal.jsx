"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import { GoogleIcon, AnimatedBorder } from "@/components/ui";
import { useGoogleAuth } from "@/hooks";

export default function LoginModal({ isOpen, onClose }) {
  const {
    signInWithGoogle,
    loading: googleLoading,
    error: googleError,
  } = useGoogleAuth();

  if (!isOpen) return null;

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

        {/* Header */}
        <div className="mb-6">
          <h2 className="text-xl font-semibold text-ink mb-2">
            Early Tester Login
          </h2>
          <p className="text-sm text-slate">
            Wow you found this! 
            <br />
            <br />
            If you aren't a Blot Early Tester, this won't work, but make sure to join the waitlist and you'll have access soon.
          </p>
        </div>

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
        {googleError && (
          <p className="text-sm text-red-500 mt-4 text-center">{googleError}</p>
        )}
      </div>
    </div>
  );
}
