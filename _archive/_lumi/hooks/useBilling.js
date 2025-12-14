import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";

import {
  PLAN_LIMITS,
  PLAN_PRICES,
  PLAN_NAMES,
  PLAN_DESCRIPTIONS,
} from "@/constants/plans";

export function useBilling() {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [plan, setPlan] = useState({
    name: "Free",
    description: "Early access - free while in beta",
    price: 0,
    billingPeriod: "month",
  });
  const [usage, setUsage] = useState({
    tokensUsed: 0,
    tokensLimit: 100,
    tokensOverage: 0,
    estimatedCharge: 0,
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
  });
  const [invoices, setInvoices] = useState([]);

  const supabase = createClient();

  // Fetch user and billing data
  useEffect(() => {
    async function fetchBillingData() {
      try {
        setLoading(true);

        // Get current user
        const {
          data: { user: currentUser },
        } = await supabase.auth.getUser();

        if (!currentUser) {
          setLoading(false);
          return;
        }

        setUser(currentUser);

        // Fetch user profile with subscription info
        // Note: If migration not applied yet, these columns may not exist
        const { data: profile, error: profileError } = await supabase
          .from("user_profiles")
          .select(
            "subscription_plan, subscription_status, stripe_customer_id, stripe_subscription_id"
          )
          .eq("user_id", currentUser.id)
          .single();

        if (profileError) {
          // If columns don't exist yet (migration not applied), use defaults
          console.warn("Profile fetch error (migration may not be applied):", profileError.message);
          // Continue with default Free plan
        }

        // Set plan based on database (or use defaults if migration not applied)
        if (profile && profile.subscription_plan) {
          const planName = profile.subscription_plan || "free";
          const isActive = profile.subscription_status === "active" || planName === "free";

          setPlan({
            name: PLAN_NAMES[planName] || PLAN_NAMES.free,
            description: PLAN_DESCRIPTIONS[planName] || PLAN_DESCRIPTIONS.free,
            price: PLAN_PRICES[planName] || PLAN_PRICES.free,
            billingPeriod: "month",
            status: profile.subscription_status || "free",
          });
        } else {
          // Default to free plan if no profile data
          setPlan({
            name: PLAN_NAMES.free,
            description: PLAN_DESCRIPTIONS.free,
            price: PLAN_PRICES.free,
            billingPeriod: "month",
            status: "free",
          });
        }

        // Fetch current period usage using the database function
        // Note: If migration not applied, this function won't exist
        const { data: usageData, error: usageError } = await supabase.rpc(
          "get_current_period_usage",
          { p_user_id: currentUser.id }
        );

        if (usageError) {
          // If function doesn't exist yet (migration not applied), use defaults
          console.warn("Usage fetch error (migration may not be applied):", usageError.message);
          // Continue with default usage (0 tokens)
        } else if (usageData && usageData.length > 0) {
          const totalTokens = parseInt(usageData[0].total_tokens) || 0;
          const planName = profile?.subscription_plan || "free";
          const tokenLimit = PLAN_LIMITS[planName] || PLAN_LIMITS.free;
          
          // For flat pricing, no overage charges - just track usage vs limit
          setUsage({
            tokensUsed: totalTokens,
            tokensLimit: tokenLimit,
            tokensOverage: 0, // No overage with flat pricing
            estimatedCharge: PLAN_PRICES[planName] || 0,
            billingPeriodStart:
              usageData[0].billing_period_start ||
              new Date(
                new Date().getFullYear(),
                new Date().getMonth(),
                1
              ).toISOString(),
            billingPeriodEnd:
              usageData[0].billing_period_end ||
              new Date(
                new Date().getFullYear(),
                new Date().getMonth() + 1,
                0
              ).toISOString(),
          });
        } else {
          // Default usage if no data
          const planName = profile?.subscription_plan || "free";
          setUsage({
            tokensUsed: 0,
            tokensLimit: PLAN_LIMITS[planName] || PLAN_LIMITS.free,
            tokensOverage: 0,
            estimatedCharge: PLAN_PRICES[planName] || 0,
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
          });
        }

        // Fetch subscription history for invoices
        const { data: subscriptionData, error: subError } = await supabase
          .from("subscriptions")
          .select("*")
          .eq("user_id", currentUser.id)
          .order("created_at", { ascending: false });

        if (subError) {
          console.error("Error fetching subscriptions:", subError);
        } else if (subscriptionData) {
          // Convert subscription records to invoice format
          const invoiceList = subscriptionData.map((sub) => {
            const planName = sub.plan_name || "free";
            const displayName = PLAN_NAMES[planName] || "Free";
            return {
              id: sub.id,
              date: sub.current_period_start,
              description: `${displayName} Plan`,
              amount: sub.base_price || 0,
              status: sub.status === "active" ? "paid" : sub.status,
            };
          });
          setInvoices(invoiceList);
        }
      } catch (error) {
        console.error("Error fetching billing data:", error);
      } finally {
        setLoading(false);
      }
    }

    fetchBillingData();
  }, [supabase]);

  // Real-time subscription for user profile updates
  useEffect(() => {
    if (!user) return;

    const channel = supabase
      .channel(`user-billing-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "user_profiles",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          console.log("User profile updated:", payload);
          const updated = payload.new;

          // Update plan in real-time
          const planName = updated.subscription_plan || "free";
          const isActive = updated.subscription_status === "active" || planName === "free";

          setPlan({
            name: PLAN_NAMES[planName] || PLAN_NAMES.free,
            description: PLAN_DESCRIPTIONS[planName] || PLAN_DESCRIPTIONS.free,
            price: PLAN_PRICES[planName] || PLAN_PRICES.free,
            billingPeriod: "month",
            status: updated.subscription_status || "free",
          });

          // Update token limit based on plan
          setUsage((prev) => ({
            ...prev,
            tokensLimit: PLAN_LIMITS[planName] || PLAN_LIMITS.free,
          }));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user, supabase]);

  return {
    user,
    loading,
    plan,
    usage,
    invoices,
  };
}
