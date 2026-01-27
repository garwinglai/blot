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
            className={`px-4 py-2 text-sm rounded-lg transition-colors ${
              isActive
                ? "bg-plum text-white"
                : "bg-silver/30 text-slate hover:bg-silver/50"
            }`}
          >
            {filter.label}
            <span className={`ml-2 ${isActive ? "text-white/70" : "text-slate/50"}`}>
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
