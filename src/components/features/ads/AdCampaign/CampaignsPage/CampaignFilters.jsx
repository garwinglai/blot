"use client";

const FILTERS = [
  { id: "all", label: "All" },
  { id: "active", label: "Active" },
  { id: "paused", label: "Paused" },
  { id: "draft", label: "Draft" },
];

export default function CampaignFilters({ activeFilter, onFilterChange, campaigns }) {
  const getCounts = (filterId) => {
    if (filterId === "all") return campaigns.length;
    return campaigns.filter((c) => c.status.toLowerCase() === filterId).length;
  };

  return (
    <div className="flex gap-2 mb-6">
      {FILTERS.map((filter) => {
        const count = getCounts(filter.id);
        const isActive = activeFilter === filter.id;
        
        return (
          <button
            key={filter.id}
            onClick={() => onFilterChange(filter.id)}
            className={`px-3 py-1.5 text-sm rounded transition-colors ${
              isActive
                ? "bg-ink text-white"
                : "bg-silver/50 text-slate hover:bg-silver"
            }`}
          >
            {filter.label}
            <span className={`ml-1.5 ${isActive ? "text-white/70" : "text-slate/50"}`}>
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
