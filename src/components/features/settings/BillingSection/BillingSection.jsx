"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useSubscription, useUsage } from "@/hooks";
import CurrentPlanCard from "./CurrentPlanCard";
import PlanSelector from "./PlanSelector";
import UsageChart from "./UsageChart";

export default function BillingSection() {
  const subscription = useSubscription();
  const usage = useUsage(1);
  const searchParams = useSearchParams();
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [toast, setToast] = useState(null);

  // Show toast on checkout success/cancel redirect
  useEffect(() => {
    const checkout = searchParams.get("checkout");
    if (checkout === "success") {
      setToast("Subscription activated! Welcome aboard.");
      subscription.refetch();
    } else if (checkout === "cancel") {
      setToast("Checkout canceled.");
    }
  }, [searchParams]);

  // Auto-dismiss toast
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 5000);
    return () => clearTimeout(t);
  }, [toast]);

  const handleSelectPlan = async (planId) => {
    setCheckoutLoading(true);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await res.json();
      if (data.url) {
        window.location.href = data.url;
      } else {
        setToast(data.error || "Failed to start checkout.");
        setCheckoutLoading(false);
      }
    } catch {
      setToast("Something went wrong. Please try again.");
      setCheckoutLoading(false);
    }
  };

  const handleManageSubscription = async () => {
    try {
      const res = await fetch("/api/billing/portal", { method: "POST" });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
    } catch {
      setToast("Failed to open billing portal.");
    }
  };

  if (subscription.loading) {
    return <div className="py-8 text-slate">Loading billing...</div>;
  }

  return (
    <div>
      <h2 className="text-lg font-medium text-ink">Billing</h2>
      <p className="text-sm text-slate mb-6">Manage your plan and track usage.</p>

      {/* Toast */}
      {toast && (
        <div className="mb-4 px-4 py-2 rounded-lg bg-plum/10 text-plum text-sm">
          {toast}
        </div>
      )}

      <UsageChart today={usage.today} />

      <CurrentPlanCard
        subscription={subscription}
        onManage={handleManageSubscription}
      />

      <PlanSelector
        currentPlan={subscription.plan}
        subscriptionStatus={subscription.status}
        onSelect={handleSelectPlan}
        loading={checkoutLoading}
      />
    </div>
  );
}
