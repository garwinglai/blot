"use client";

const VIEWS = [
  { id: "meta", label: "Meta Ads" },
  { id: "instagram", label: "Instagram" },
];

export default function ResearchViewTabs({ view, onChange }) {
  return (
    <div className="flex gap-1 p-1 bg-slate/8 rounded-lg">
      {VIEWS.map((v) => {
        const active = view === v.id;
        return (
          <button
            key={v.id}
            type="button"
            onClick={() => onChange(v.id)}
            className={`flex-1 flex items-center justify-center rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
              active ? "bg-paper text-ink shadow-sm" : "text-slate hover:text-ink"
            }`}
          >
            {v.label}
          </button>
        );
      })}
    </div>
  );
}
