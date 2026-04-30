"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import DatePresetFilter from "../DatePresetFilter";

const TABS = [
  { id: "overview", label: "Overview" },
  { id: "campaign", label: "Campaign" },
  { id: "plan", label: "Plan" },
];

export default function CampaignTabs({
  activeTab,
  onTabChange,
  datePreset,
  onDatePresetChange,
  showReanalyze,
  lastAnalyzedAt,
  onReanalyze,
  isRefreshing,
  draftMode = false,
}) {
  const showDatePicker = !draftMode && activeTab !== "overview";
  const visibleTabs = draftMode ? TABS.filter((t) => t.id !== "campaign") : TABS;

  return (
    <div className="flex items-center justify-between py-2">
      <div className="inline-flex items-center bg-slate/5 rounded-lg p-0.5">
        {visibleTabs.map((tab) => (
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
          <DatePresetFilter value={datePreset} onChange={onDatePresetChange} />
        )}
        {showReanalyze && (
          <ReanalyzeControl
            lastAnalyzedAt={lastAnalyzedAt}
            onReanalyze={onReanalyze}
            isRefreshing={isRefreshing}
          />
        )}
      </div>
    </div>
  );
}

function ReanalyzeControl({ lastAnalyzedAt, onReanalyze, isRefreshing }) {
  const relative = lastAnalyzedAt ? formatRelative(new Date(lastAnalyzedAt)) : "never";
  return (
    <div className="flex items-center gap-3">
      <span className="text-[12px] text-slate/60">
        Last analyzed <span className="text-ink/80">{relative}</span>
      </span>
      <button
        type="button"
        onClick={onReanalyze}
        disabled={isRefreshing}
        className="inline-flex items-center gap-1.5 text-[12px] font-medium text-plum bg-plum/10 hover:bg-plum/15 transition-colors px-2.5 py-1 rounded-md disabled:opacity-60"
      >
        <ArrowPathIcon className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
        {isRefreshing ? "Reanalyzing..." : "Reanalyze"}
      </button>
    </div>
  );
}

function formatRelative(date) {
  const diffMs = Date.now() - date.getTime();
  const seconds = Math.floor(diffMs / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
