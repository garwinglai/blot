/**
 * useOnboardingAuth Hook
 *
 * Handles authentication check and redirect logic for onboarding
 */

import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";
import { useRouter } from "next/navigation";

export function useOnboardingAuth() {
  const [user, setUser] = useState(null);
  const [isChecking, setIsChecking] = useState(true);
  const supabase = createClient();
  const router = useRouter();

  useEffect(() => {
    async function checkAuth() {
      try {
        const {
          data: { user },
        } = await supabase.auth.getUser();

        if (!user) {
          router.push("/sign-in");
          return;
        }

        // Check if onboarding is already completed
        const { data: userProfile } = await supabase
          .from("user_profiles")
          .select("onboarding_completed")
          .eq("user_id", user.id)
          .single();

        if (userProfile?.onboarding_completed) {
          console.log("✅ Onboarding already completed, redirecting...");
          router.push("/campaigns/create");
          return;
        }

        setUser(user);
      } catch (error) {
        console.error("❌ Auth check error:", error);
        router.push("/sign-in");
      } finally {
        setIsChecking(false);
      }
    }

    checkAuth();
  }, [supabase, router]);

  return { user, isChecking };
}
