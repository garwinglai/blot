"use client";

import { CenteredLayout } from "@/components/features/platform";

export default function RecommendationsPage() {
  return (
    <CenteredLayout>
      <div className="text-center py-20">
        <h1 className="text-3xl font-semibold text-ink mb-4">Ad Recommendations</h1>
        <p className="text-slate">Actionable insights for your ads</p>
      </div>
    </CenteredLayout>
  );
}
