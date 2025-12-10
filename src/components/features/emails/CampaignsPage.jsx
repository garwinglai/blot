"use client";

import { CenteredLayout } from "@/components/features/platform";

export default function CampaignsPage() {
  return (
    <CenteredLayout>
      <div className="text-center py-20">
        <h1 className="text-3xl font-semibold text-ink mb-4">Email Campaigns</h1>
        <p className="text-slate">Create and send email campaigns</p>
      </div>
    </CenteredLayout>
  );
}
