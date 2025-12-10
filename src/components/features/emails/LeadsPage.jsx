"use client";

import { CenteredLayout } from "@/components/features/platform";

export default function LeadsPage() {
  return (
    <CenteredLayout>
      <div className="text-center py-20">
        <h1 className="text-3xl font-semibold text-ink mb-4">Leads</h1>
        <p className="text-slate">Scraped leads list and export</p>
      </div>
    </CenteredLayout>
  );
}
