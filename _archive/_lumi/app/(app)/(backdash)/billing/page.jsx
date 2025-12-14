"use client";

import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import BackdashPageContainer from "@/components/layout/BackdashPageContainer";
import PageHeader from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import ErrorState from "@/components/ui/ErrorState";
import PlanCard from "@/components/billing/PlanCard";
import UsageStatsCard from "@/components/billing/UsageStatsCard";
import PaymentHistoryCard from "@/components/billing/PaymentHistoryCard";
import UpgradeDrawer from "@/components/billing/UpgradeDrawer";
import { useBilling } from "@/hooks/useBilling";

const INFO_ITEMS = [
  {
    label: "Early access",
    text: "you're using Blot for free as an early adopter.",
  },
  {
    label: "Thank you",
    text: "we appreciate you trying out Blot and helping us build something great.",
  },
  {
    label: "No charges",
    text: "your account will remain free during early access.",
  },
];

export default function Billing() {
  const { user, loading, plan, usage, invoices } = useBilling();
  const [isUpgradeDrawerOpen, setIsUpgradeDrawerOpen] = useState(false);
  const [showNotification, setShowNotification] = useState(null);
  const searchParams = useSearchParams();

  // Check for upgrade success/cancel params
  useEffect(() => {
    const upgradeStatus = searchParams.get("upgrade");
    if (upgradeStatus === "success") {
      setShowNotification({
        type: "success",
        message: "Subscription activated! Your plan is now active.",
      });
      // Clear URL param after 5 seconds
      setTimeout(() => {
        window.history.replaceState({}, "", "/billing");
        setShowNotification(null);
      }, 5000);
    } else if (upgradeStatus === "canceled") {
      setShowNotification({
        type: "info",
        message: "Checkout canceled. You can upgrade anytime.",
      });
      setTimeout(() => {
        window.history.replaceState({}, "", "/billing");
        setShowNotification(null);
      }, 5000);
    }
  }, [searchParams]);

  if (loading) {
    return <LoadingState />;
  }

  if (!user) {
    return (
      <ErrorState
        title="Access Denied"
        message="Please sign in to view your billing information."
      />
    );
  }

  return (
    <BackdashPageContainer>
      {/* Success/Cancel Notification Banner */}
      {showNotification && (
        <div
          className={`mb-6 p-4 rounded-xl border animate-slide-down ${
            showNotification.type === "success"
              ? "bg-green-50 border-green-200 text-green-800"
              : "bg-blue-50 border-blue-200 text-blue-800"
          }`}
        >
          <div className="flex items-center gap-2">
            {showNotification.type === "success" ? (
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M5 13l4 4L19 7"
                />
              </svg>
            ) : (
              <svg
                className="w-5 h-5"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                />
              </svg>
            )}
            <span className="text-sm font-medium">
              {showNotification.message}
            </span>
          </div>
        </div>
      )}

      <PageHeader
        title="Billing & subscription"
        subtitle="Manage your subscription and billing information."
        infoItems={INFO_ITEMS}
      />

      {/* Plan and Usage in Flex Row */}
      <div className="flex gap-6 mb-12">
        <div className="flex-1">
          <PlanCard
            plan={plan}
            onUpgrade={() => setIsUpgradeDrawerOpen(true)}
          />
        </div>
        <div className="flex-1">
          <UsageStatsCard usage={usage} />
        </div>
      </div>

      <PaymentHistoryCard invoices={invoices} />

      {/* Upgrade Drawer */}
      <UpgradeDrawer
        isOpen={isUpgradeDrawerOpen}
        onClose={() => setIsUpgradeDrawerOpen(false)}
        currentPlan={plan?.name}
      />

      <style jsx>{`
        @keyframes slide-down {
          from {
            opacity: 0;
            transform: translateY(-20px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }
        .animate-slide-down {
          animation: slide-down 0.4s ease-out forwards;
        }
      `}</style>
    </BackdashPageContainer>
  );
}
