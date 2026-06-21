"use client";

import DatePresetFilter from "../DatePresetFilter";

const TABS = [
  { id: "campaign", label: "Campaign" },
  { id: "report", label: "Blot's Analysis" },
];

export default function CampaignTabs({
  activeTab,
  onTabChange,
  datePreset,
  onDatePresetChange,
  startDate,
  rightSlot,
}) {
  // Date range only applies to the raw-data Campaign tab. The Report tab carries
  // its own analyze freshness + reanalyze control.
  const showDatePicker = activeTab === "campaign";

  return (
    <div className="flex items-center justify-between py-2">
      <div className="inline-flex items-center bg-slate/5 rounded-lg p-0.5">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => onTabChange(tab.id)}
            aria-current={activeTab === tab.id ? "page" : undefined}
            className={`px-3 py-1 text-sm rounded-md transition-all ${
              activeTab === tab.id
                ? "bg-paper text-ink shadow-sm"
                : "text-slate/60 hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-3">
        {showDatePicker && (
          <DatePresetFilter value={datePreset} onChange={onDatePresetChange} startDate={startDate} />
        )}
        {rightSlot}
      </div>
    </div>
  );
}
