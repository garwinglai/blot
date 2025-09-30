import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "../utils/supabase/client";

/**
 * Custom hook to redirect authenticated users away from public auth pages
 * Use this on sign-in, sign-up, forgot-password pages
 * @param {string} redirectTo - Where to redirect authenticated users (default: "/")
 */
export function useAuthRedirect(redirectTo = "/") {
  const router = useRouter();

  useEffect(() => {
    const checkAuth = async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      
      if (user) {
        router.push(redirectTo);
      }
    };

    checkAuth();
  }, [router, redirectTo]);
}
