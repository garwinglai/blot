"use client";

import BackdashPageContainer from "@/components/layout/BackdashPageContainer";
import PageHeader from "@/components/ui/PageHeader";
import LoadingState from "@/components/ui/LoadingState";
import ErrorState from "@/components/ui/ErrorState";
import PlanCard from "@/components/billing/PlanCard";
import UsageStatsCard from "@/components/billing/UsageStatsCard";
import { useBilling } from "@/hooks/useBilling";

const INFO_ITEMS = [
  { label: "Early access", text: "you're using Lumi for free as an early adopter." },
  { label: "Thank you", text: "we appreciate you trying out Lumi and helping us build something great." },
  { label: "No charges", text: "your account will remain free during early access." },
];

export default function Billing() {
  const { user, loading, plan, usageStats } = useBilling();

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

      <PlanCard plan={plan} />

      <UsageStatsCard stats={usageStats} />
    </BackdashPageContainer>
  );
}
