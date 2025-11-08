import { useState, useEffect } from "react";
import { createClient } from "../utils/supabase/client";
import { useRouter } from "next/navigation";

/**
 * Custom hook to check authentication and redirect if user is already logged in
 * @param {string} redirectTo - Where to redirect if authenticated (default: "/campaigns/create")
 * @returns {boolean} - Whether the auth check is complete and user is not authenticated
 */
export function useAuthRedirect(redirectTo = "/campaigns/create") {
  const [isReady, setIsReady] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const checkAuth = async () => {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (user) {
          console.log("User authenticated, checking onboarding status...");
          setIsAuthenticated(true);

          // Check if user has completed onboarding
          const { data: profile, error: profileError } = await supabase
            .from("user_profiles")
            .select("onboarding_completed")
            .eq("user_id", user.id)
            .single();

          if (profileError) {
            console.error("Error fetching onboarding status:", profileError);
            // If can't check, assume they need onboarding
            router.push("/onboarding");
            return;
          }

          // Redirect based on onboarding status
          if (!profile?.onboarding_completed) {
            console.log("Onboarding not completed, redirecting to /onboarding");
            router.push("/onboarding");
          } else {
            console.log("Onboarding complete, redirecting to", redirectTo);
            router.push(redirectTo);
          }
          return;
        }

        setIsReady(true);
        setIsAuthenticated(false);
      } catch (error) {
        console.error("Auth check failed:", error);
        setIsReady(true);
        setIsAuthenticated(false);
      }
    };

    checkAuth();
  }, [router, redirectTo]);

  return { isReady, isAuthenticated };
}
