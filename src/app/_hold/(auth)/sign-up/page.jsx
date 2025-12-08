"use client";

import { useAuthRedirect } from "@/hooks/useAuthRedirect";
import { useSignup } from "@/hooks/useSignup";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import LandingNav from "@/components/nav/LandingNav";
import SignupForm from "@/components/auth/SignupForm";
import AuthMessage from "@/components/auth/AuthMessage";
import AuthDivider from "@/components/auth/AuthDivider";
import GoogleAuthButton from "@/components/auth/GoogleAuthButton";
import Link from "next/link";

export default function SignUp() {
  const { isReady } = useAuthRedirect();
  const {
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
  } = useSignup();

  if (!isReady) {
    return (
      <div className="h-screen bg-bg-light overflow-hidden flex items-center justify-center">
        <LoadingSpinner message="Checking authentication..." />
      </div>
    );
  }

  return (
    <div className="h-screen bg-bg-light overflow-hidden">
      <LandingNav showAuthButtons={false} />

      <div className="h-full pt-24 px-6 flex items-center justify-center bg-bg-light overflow-y-auto">
        <div className="w-full max-w-md py-8">
          <div className="bg-bg-light border-2 border-bg-dark rounded-xl p-8">
            <h1 className="text-2xl font-medium text-bg-dark mb-6">Sign up</h1>

            <AuthMessage type="error" message={error} />
            <AuthMessage type="success" message={message} />

            <SignupForm
              email={email}
              setEmail={setEmail}
              password={password}
              setPassword={setPassword}
              confirmPassword={confirmPassword}
              setConfirmPassword={setConfirmPassword}
              loading={loading}
              onSubmit={handleEmailSignup}
            />

            <AuthDivider />

            <GoogleAuthButton onClick={handleGoogleSignup} mode="signup" />

            <p className="mt-6 text-center text-sm text-neutral-dark font-light">
              Already have an account?{" "}
              <Link href="/sign-in" className="text-bg-dark hover:underline font-medium">
                Log in
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
