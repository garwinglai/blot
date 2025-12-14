"use client";

import { useAuthRedirect } from "@/hooks/useAuthRedirect";
import { useLogin } from "@/hooks/useLogin";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import LandingNav from "@/components/nav/LandingNav";
import LoginForm from "@/components/auth/LoginForm";
import AuthMessage from "@/components/auth/AuthMessage";
import AuthDivider from "@/components/auth/AuthDivider";
import GoogleAuthButton from "@/components/auth/GoogleAuthButton";
import Link from "next/link";

export default function LogIn() {
  const { isReady } = useAuthRedirect();
  const {
    email,
    setEmail,
    password,
    setPassword,
    loading,
    error,
    handleEmailLogin,
    handleGoogleLogin,
  } = useLogin();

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
            <h1 className="text-2xl font-medium text-bg-dark mb-6">Log in</h1>

            <AuthMessage type="error" message={error} />

            <LoginForm
              email={email}
              setEmail={setEmail}
              password={password}
              setPassword={setPassword}
              loading={loading}
              onSubmit={handleEmailLogin}
            />

            <AuthDivider />

            <GoogleAuthButton onClick={handleGoogleLogin} mode="login" />

            <p className="mt-6 text-center text-sm text-neutral-dark font-light">
              Don&apos;t have an account?{" "}
              <Link href="/sign-up" className="text-bg-dark hover:underline font-medium">
                Sign up
              </Link>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
