"use client";

const TABS = [
  { id: "meta", label: "On Meta" },
  { id: "drafts", label: "Blot's Drafts" },
];

export default function CampaignsTabs({ activeTab, onChange, counts = {} }) {
  return (
    <div className="flex items-center gap-1">
      {TABS.map((tab) => {
        const isActive = activeTab === tab.id;
        const count = counts[tab.id];
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => onChange(tab.id)}
            className={`relative px-3 py-2 text-sm transition-colors ${
              isActive ? "text-ink font-medium" : "text-slate hover:text-ink"
            }`}
          >
            <span>{tab.label}</span>
            {typeof count === "number" && (
              <span className={`ml-1.5 text-xs ${isActive ? "text-slate" : "text-slate/60"}`}>
                {count}
              </span>
            )}
            {isActive && (
              <span className="absolute bottom-0 left-0 right-0 h-px bg-ink" />
            )}
          </button>
        );
      })}
    </div>
  );
}
