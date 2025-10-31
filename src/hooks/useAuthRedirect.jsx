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
          console.log("User already authenticated, redirecting to", redirectTo);
          setIsAuthenticated(true);
          router.push(redirectTo);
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
