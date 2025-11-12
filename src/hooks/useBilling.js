import { useState, useEffect } from "react";
import { createClient } from "@/utils/supabase/client";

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
          const isPro =
            profile.subscription_plan === "pro" &&
            profile.subscription_status === "active";

          setPlan({
            name: isPro ? "Pro" : "Free",
            description: isPro
              ? "Full access to all features"
              : "Early access - free while in beta",
            price: isPro ? 28 : 0,
            billingPeriod: "month",
            status: profile.subscription_status || "free",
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
          const tokenLimit =
            profile?.subscription_plan === "pro" ? 1000 : 100;
          const overage = Math.max(0, totalTokens - tokenLimit);
          const overageCharge = overage * 0.04;
          const baseCharge =
            profile?.subscription_plan === "pro" ? 28 : 0;

          setUsage({
            tokensUsed: totalTokens,
            tokensLimit: tokenLimit,
            tokensOverage: overage,
            estimatedCharge: baseCharge + overageCharge,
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
          const invoiceList = subscriptionData.map((sub) => ({
            id: sub.id,
            date: sub.current_period_start,
            description: `${sub.plan_name === "pro" ? "Pro" : "Free"} Plan`,
            amount: sub.base_price || 0,
            status: sub.status === "active" ? "paid" : sub.status,
          }));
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
          const isPro =
            updated.subscription_plan === "pro" &&
            updated.subscription_status === "active";

          setPlan({
            name: isPro ? "Pro" : "Free",
            description: isPro
              ? "Full access to all features"
              : "Early access - free while in beta",
            price: isPro ? 28 : 0,
            billingPeriod: "month",
            status: updated.subscription_status || "free",
          });

          // Update token limit based on plan
          setUsage((prev) => ({
            ...prev,
            tokensLimit: isPro ? 1000 : 100,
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
