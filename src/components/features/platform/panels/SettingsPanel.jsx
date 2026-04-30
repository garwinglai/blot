"use client";

import IntegrationsSection from "@/components/features/settings/IntegrationsSection/IntegrationsSection";

export default function SettingsPanel() {
  return (
    <div className="flex flex-col h-full overflow-hidden p-3">
      <div className="flex items-center gap-2 mb-3 px-1">
        <h2 className="text-lg font-semibold text-ink">Settings</h2>
      </div>
      <div className="flex-1 min-h-0 overflow-y-auto">
        <IntegrationsSection />
      </div>
    </div>
  );
}
