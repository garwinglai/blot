"use client";

import SourceOption from "./SourceOption";

const SOURCE_ORDER = ["website", "shopify", "canva"];
function getSourceLabels(websiteUrl) {
  const websiteLabel = websiteUrl ? websiteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "") : "Your Website";
  return { website: websiteLabel, shopify: "Shopify", canva: "Canva" };
}

/**
 * Per-category source selector. Shows radio options for each source that has data.
 * Auto-selects if only one source available.
 */
export default function CategoryPicker({ category, label, sources, selected, onSelect, websiteUrl }) {
  // sources: { website: data, shopify: data, canva: data } — only non-null entries have data
  const available = SOURCE_ORDER.filter((key) => sources[key] != null);
  if (available.length === 0) return null;

  return (
    <div>
      <h4 className="text-xs uppercase tracking-wider text-slate/60 mb-2">{label}</h4>
      <div className="space-y-2">
        {available.map((key) => (
          <SourceOption
            key={key}
            label={getSourceLabels(websiteUrl)[key]}
            selected={selected === key}
            onSelect={() => onSelect(selected === key ? null : key)}
            category={category}
            data={sources[key]}
          />
        ))}
      </div>
    </div>
  );
}
