"use client";

const TABS = [
  { id: "search", label: "Search" },
  { id: "saved", label: "Saved" },
];

export default function ResearchTabs({ activeTab, onChange, searchCount = 0, savedCount = 0 }) {
  const counts = { search: searchCount, saved: savedCount };

  return (
    <div className="flex gap-1 p-1 bg-slate/8 rounded-lg">
      {TABS.map((tab) => {
        const active = activeTab === tab.id;
        const count = counts[tab.id];
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`flex-1 flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              active ? "bg-paper text-ink shadow-sm" : "text-slate hover:text-ink"
            }`}
          >
            {tab.label}
            {count > 0 && (
              <span className={`text-xs ${active ? "text-slate" : "text-slate/65"}`}>{count}</span>
            )}
          </button>
        );
      })}
    </div>
  );
}
