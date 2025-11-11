"use client";

import { useState } from "react";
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
    text: "you're using Lumi for free as an early adopter.",
  },
  {
    label: "Thank you",
    text: "we appreciate you trying out Lumi and helping us build something great.",
  },
  {
    label: "No charges",
    text: "your account will remain free during early access.",
  },
];

export default function Billing() {
  const { user, loading, plan, usage, invoices } = useBilling();
  const [isUpgradeDrawerOpen, setIsUpgradeDrawerOpen] = useState(false);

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
      <PageHeader
        title="Billing & subscription"
        subtitle="Manage your subscription and billing information."
        infoItems={INFO_ITEMS}
      />

      <PlanCard plan={plan} onUpgrade={() => setIsUpgradeDrawerOpen(true)} />

      <UsageStatsCard usage={usage} />

      <PaymentHistoryCard invoices={invoices} />

      {/* Upgrade Drawer */}
      <UpgradeDrawer
        isOpen={isUpgradeDrawerOpen}
        onClose={() => setIsUpgradeDrawerOpen(false)}
      />
    </BackdashPageContainer>
  );
}
