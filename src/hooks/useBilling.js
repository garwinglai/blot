import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";

export function useBilling() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function getUser() {
      try {
        const supabase = createClient();
        const {
          data: { user: currentUser },
        } = await supabase.auth.getUser();
        setUser(currentUser);
      } catch (error) {
        console.error("Error fetching user:", error);
      } finally {
        setLoading(false);
      }
    }

    getUser();
  }, []);

  // Mock plan data - will be replaced with real data from database
  const plan = {
    name: "Early access",
    description: "Free usage",
    price: 0,
  };

  // Mock usage stats - will be replaced with real data from database
  const usageStats = [
    { label: "API calls", value: 0 },
    { label: "Storage used", value: 0 },
  ];

  return {
    user,
    loading,
    plan,
    usageStats,
  };
}
