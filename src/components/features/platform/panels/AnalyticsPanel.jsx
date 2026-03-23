"use client";

import AnalyticsContent from "@/components/features/analytics/AnalyticsContent";

export default function AnalyticsPanel() {
  return (
    <div className="flex flex-col h-full overflow-y-auto px-4 pt-6">
      <h2 className="text-lg font-semibold text-ink mb-4">Analytics</h2>
      <AnalyticsContent />
    </div>
  );
}
