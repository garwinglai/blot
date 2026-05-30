"use client";

export default function NewCampaignSuggestion({ product, onStartNew }) {
  return (
    <div className="mt-3 flex items-center gap-3 p-3 rounded-lg border border-plum/20 bg-plum/5">
      <div className="flex-1 text-sm text-ink/80">
        {product
          ? `Detected a new product: "${product}". Each product should have its own campaign.`
          : "This looks like a different product. Each product should have its own campaign."}
      </div>
      <button
        onClick={onStartNew}
        className="shrink-0 px-3 py-1.5 text-xs font-medium text-cream bg-coal rounded-md hover:bg-coal/80 transition-colors"
      >
        Start new campaign
      </button>
    </div>
  );
}
