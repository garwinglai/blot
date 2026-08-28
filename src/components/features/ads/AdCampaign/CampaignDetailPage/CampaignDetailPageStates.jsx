"use client";

import Link from "next/link";
import { CenteredLayout } from "@/components/layout";

export function CampaignLoadingState({ maxWidth }) {
  return (
    <CenteredLayout maxWidth={maxWidth}>
      <div className="py-12 text-center">
        <div className="w-8 h-8 border-2 border-plum border-t-transparent rounded-full animate-spin mx-auto mb-4" />
        <p className="text-slate">Loading campaign...</p>
      </div>
    </CenteredLayout>
  );
}

export function CampaignErrorState({ maxWidth, error, campaignId }) {
  return (
    <CenteredLayout maxWidth={maxWidth}>
      <div className="py-12 text-center">
        <p className="text-apricot-deep mb-2">{error || "Campaign not found"}</p>
        <p className="text-sm text-slate mb-6">Campaign ID: {campaignId}</p>
        <Link href="/ads/campaign" className="text-plum hover:underline">
          Back to campaigns
        </Link>
      </div>
    </CenteredLayout>
  );
}
