"use client";

import { useState } from "react";
import Image from "next/image";
import { Input, GoogleIcon, AnimatedBorder, ErrorMessage } from "@/components/ui";
import { useGoogleAuth, useEmailAuth } from "@/hooks";

export default function AdminLoginPage({ next = "/admin/users" }) {
  const { signInWithGoogle, loading: googleLoading, error: googleError } = useGoogleAuth();
  const { signIn, loading: emailLoading, error: emailError, clearError } = useEmailAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");

  const isLoading = googleLoading || emailLoading;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!email || !password) return;
    clearError();
    await signIn(email, password, next);
  };

  return (
    <div className="flex-1 flex items-center justify-center">
      <div className="w-full max-w-sm px-6">
        <div className="flex justify-center mb-8">
          <Image src="/logo/wordmark-primary.png" alt="Blot" width={80} height={24} className="h-6 w-auto" unoptimized />
        </div>

        <h1 className="text-lg font-medium text-ink text-center mb-1">Admin Login</h1>
        <p className="text-sm text-slate text-center mb-6">Requires a @blot.dev email</p>

        <form onSubmit={handleSubmit} className="space-y-3 mb-4">
          <Input type="email" placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} disabled={isLoading} autoComplete="email" />
          <Input type="password" placeholder="Password" value={password} onChange={(e) => setPassword(e.target.value)} disabled={isLoading} autoComplete="current-password" />
          <button
            type="submit"
            disabled={isLoading || !email || !password}
            className="w-full px-4 py-2.5 rounded-md bg-coal text-cream text-sm font-medium hover:bg-coal/90 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {emailLoading ? "Signing in..." : "Sign in"}
          </button>
        </form>

        {emailError && <div className="text-sm text-center text-apricot mb-4">{emailError.message || emailError}</div>}

        <div className="flex items-center gap-3 mb-4">
          <div className="flex-1 h-px bg-silver/50" />
          <span className="text-xs text-slate">or</span>
          <div className="flex-1 h-px bg-silver/50" />
        </div>

        <div className="relative">
          <AnimatedBorder />
          <button
            /**
             * ⚠️ `mode: "login"` is required. Google OAuth signs up unknown
             * users by default, so without it a stranger gets a real account.
             * /auth/callback rolls it back (lib/auth/rejectNewOAuthLogin.js).
             *
             * No `from` on purpose. A refusal here is always a stranger, so it
             * goes to "/", where the log-in modal shows the error.
             */
            onClick={() => signInWithGoogle(next, { mode: "login" })}
            disabled={isLoading}
            className="relative w-full flex items-center justify-center gap-3 px-4 py-3 rounded-md hover:bg-coal/5 transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <GoogleIcon className="w-5 h-5" />
            <span className="text-sm font-medium text-ink">{googleLoading ? "Loading..." : "Continue with Google"}</span>
          </button>
        </div>

        <ErrorMessage message={googleError} className="mt-4 text-center" />
      </div>
    </div>
  );
}
