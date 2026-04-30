"use client";

const SELECTORS = [
  { key: "layout", label: "Layout" },
  { key: "verdict", label: "Verdict" },
  { key: "settings", label: "Settings" },
  { key: "numbers", label: "Numbers" },
  { key: "comparison", label: "Comparison" },
  { key: "imported", label: "Imported" },
  { key: "history", label: "History" },
  { key: "loading", label: "Loading" },
  { key: "fixture", label: "Fixture" },
];

export default function Toolbar({ values, options, onChange }) {
  return (
    <div className="sticky top-0 z-40 border-b border-slate/15 bg-paper/95 backdrop-blur">
      <div className="max-w-5xl mx-auto px-6 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-[11px] uppercase tracking-wide text-slate font-medium mr-2">
          /design-preview/campaign
        </span>
        {SELECTORS.map(({ key, label }) => (
          <Selector
            key={key}
            label={label}
            value={values[key]}
            options={options[key]}
            onChange={(v) => onChange(key, v)}
          />
        ))}
      </div>
    </div>
  );
}

function Selector({ label, value, options, onChange }) {
  return (
    <label className="flex items-center gap-1.5 text-[12px]">
      <span className="text-slate">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-paper border border-slate/25 rounded px-2 py-1 text-ink text-[12px] focus:outline-none focus:border-plum/50"
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
      </select>
    </label>
  );
}
