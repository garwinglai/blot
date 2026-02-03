"use client";

import DatePresetFilter from "../DatePresetFilter";

const TABS = [
  { id: "campaign", label: "Campaign" },
  { id: "adsets", label: "Ad Sets" },
  { id: "ads", label: "Ads" },
  { id: "assets", label: "Assets" },
];

export default function CampaignTabs({ activeTab, onTabChange, datePreset, onDatePresetChange }) {
  return (
    <div className="flex items-center justify-between border-b border-slate/10">
      <div className="flex gap-1">
        {TABS.map((tab) => (
          <TabButton key={tab.id} tab={tab} activeTab={activeTab} onTabChange={onTabChange} />
        ))}
      </div>
      <DatePresetFilter value={datePreset} onChange={onDatePresetChange} />
    </div>
  );
}

function TabButton({ tab, activeTab, onTabChange }) {
  return (
    <button
      onClick={() => onTabChange(tab.id)}
      className={`px-4 py-3 text-sm font-medium transition-colors relative ${
        activeTab === tab.id ? "text-plum" : "text-slate hover:text-ink"
      }`}
    >
      {tab.label}
      {activeTab === tab.id && (
        <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-plum" />
      )}
    </button>
  );
}
