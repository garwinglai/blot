"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { validateLoginForm } from "@/utils/auth/validation";
import { getAuthErrorMessage } from "@/utils/auth/errorHandler";
import LoadingSpinner from "@/components/loading/LoadingSpinner";
import LandingNav from "@/components/nav/LandingNav";
import LoginForm from "@/components/auth/LoginForm";
import AuthMessage from "@/components/auth/AuthMessage";
import Link from "next/link";

export default function AdminSignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [alertMessage, setAlertMessage] = useState(null);
  const [showUserSignInLink, setShowUserSignInLink] = useState(false);
  const [showUserSignUpLink, setShowUserSignUpLink] = useState(false);
  const router = useRouter();

  const handleEmailLogin = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setAlertMessage(null);
    setShowUserSignInLink(false);
    setShowUserSignUpLink(false);

    const validationError = validateLoginForm(email, password);
    if (validationError) {
      setError(validationError);
      setLoading(false);
      return;
    }

    try {
      const supabase = createClient();

      // Attempt to sign in
      const { data: authData, error: authError } =
        await supabase.auth.signInWithPassword({
          email,
          password,
        });

      if (authError) {
        // Check if user doesn't exist
        if (
          authError.message.includes("Invalid login credentials") ||
          authError.message.includes("Email not confirmed") ||
          authError.code === "invalid_credentials"
        ) {
          setAlertMessage("Incorrect email or email not found.");
          setShowUserSignUpLink(true);
        } else {
          setError(getAuthErrorMessage(authError, "login"));
        }
        setLoading(false);
        return;
      }

      // If sign-in successful, check if user is admin
      if (authData?.user) {
        const { data: profile, error: profileError } = await supabase
          .from("user_profiles")
          .select("is_admin")
          .eq("user_id", authData.user.id)
          .single();

        if (profileError) {
          // Profile doesn't exist or error fetching
          if (profileError.code === "PGRST116") {
            // No profile found
            setAlertMessage("User profile not found. Please contact support.");
            setShowUserSignUpLink(true);
          } else {
            console.error("Error fetching user profile:", profileError);
            setError("Error checking admin status. Please try again.");
          }
          await supabase.auth.signOut();
          setLoading(false);
          return;
        }

        if (profile?.is_admin) {
          // User is admin, navigate to admin dashboard
          router.push("/admin/dashboard");
          router.refresh();
        } else {
          // User exists but is not admin
          setAlertMessage(
            "You do not have admin access. This is an admin-only area."
          );
          setShowUserSignInLink(true);
          // Sign out the user since they shouldn't be logged in here
          await supabase.auth.signOut();
        }
      }
    } catch (err) {
      console.error("Admin sign in error:", err);
      setError("An unexpected error occurred. Please try again later.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-screen bg-bg-light overflow-hidden">
      <LandingNav showAuthButtons={false} />

      <div className="h-full pt-24 px-6 flex items-center justify-center bg-bg-light overflow-y-auto">
        <div className="w-full max-w-md py-8">
          <div className="bg-bg-light border-2 border-bg-dark rounded-xl p-8">
            <h1 className="text-2xl font-medium text-bg-dark mb-6">
              Admin Sign In
            </h1>

            <AuthMessage type="error" message={error} />

            {alertMessage && (
              <div className="mb-4 p-4 bg-yellow-50 border border-yellow-200 rounded-lg">
                <p className="text-sm text-yellow-800">{alertMessage}</p>
                {showUserSignInLink && (
                  <p className="mt-2 text-sm">
                    <Link
                      href="/sign-in"
                      className="text-bg-dark hover:underline font-medium"
                    >
                      Go to user sign-in page →
                    </Link>
                  </p>
                )}
                {showUserSignUpLink && (
                  <p className="mt-2 text-sm">
                    If you meant to login to the user area,{" "}
                    <Link
                      href="/sign-up"
                      className="text-bg-dark hover:underline font-medium"
                    >
                      go to user sign-up page →
                    </Link>
                  </p>
                )}
              </div>
            )}

            <LoginForm
              email={email}
              setEmail={setEmail}
              password={password}
              setPassword={setPassword}
              loading={loading}
              onSubmit={handleEmailLogin}
            />
          </div>
          <p className="mt-6 text-center text-sm text-neutral-dark font-light">
            <Link
              href="/sign-in"
              className="text-bg-dark hover:underline font-medium"
            >
              Go to user sign-in page
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
