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

  // Mock plan data - will be replaced with real Stripe data
  const plan = {
    name: "Free",
    description: "Early access - free while in beta",
    price: 0,
    billingPeriod: "month",
  };

  // Mock usage data - will be replaced with real usage from Stripe metering
  // Test data shows 350 tokens used out of 100 free (Free plan)
  const usage = {
    tokensUsed: 350, // Test: 350 tokens used
    tokensLimit: 100, // Free plan: 100 tokens
    tokensOverage: 250, // 350 - 100 = 250 overage tokens
    estimatedCharge: 0, // Free plan: no charges yet
    billingPeriodStart: new Date(
      new Date().getFullYear(),
      new Date().getMonth(),
      1
    ).toISOString(),
    billingPeriodEnd: new Date(
      new Date().getFullYear(),
      new Date().getMonth() + 1,
      0
    ).toISOString(),
  };

  // Mock invoice history - will be replaced with real Stripe invoices
  const invoices = [
    // Empty for Free plan users
    // Will show invoices once they upgrade:
    // {
    //   id: "inv_123",
    //   date: "2025-11-01",
    //   description: "Pro Plan + Usage",
    //   amount: 28.00,
    //   status: "paid"
    // }
  ];

  return {
    user,
    loading,
    plan,
    usage,
    invoices,
  };
}
