"use client";

import { ArrowRightIcon } from "@heroicons/react/24/outline";

export default function ImportedNotice({ campaign, variant = "tag" }) {
  if (campaign.source !== "imported") return null;
  const needsProduct = !campaign.hasProductData;
  if (variant === "none") return null;
  if (variant === "banner") return <Banner needsProduct={needsProduct} />;
  if (variant === "card") return <Card needsProduct={needsProduct} />;
  return null; // "tag" is rendered inline in SettingsStrip
}

function Banner({ needsProduct }) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-2.5 rounded-lg border border-plum/20 bg-plum/5">
      <p className="text-sm text-ink">
        <span className="font-medium">Imported from Meta.</span>{" "}
        {needsProduct
          ? "Connect your product so Blot can score this against your real economics."
          : "Blot generated a retroactive plan from your campaign history."}
      </p>
      {needsProduct && (
        <button className="shrink-0 inline-flex items-center gap-1.5 text-sm text-plum hover:text-plum/80 font-medium">
          Connect product <ArrowRightIcon className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

function Card({ needsProduct }) {
  return (
    <div className="rounded-xl border border-plum/15 bg-paper px-5 py-4 space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-sm font-semibold text-ink">Imported from Meta</h3>
        <span className="text-[11px] uppercase tracking-wide text-plum/70">Plan retroactively built</span>
      </div>
      <p className="text-sm text-slate leading-relaxed">
        {needsProduct
          ? "Right now Blot is using industry benchmarks to score this campaign. Connect your product margin and price for a verdict tied to your real economics."
          : "Blot inferred your target from your brand profile and campaign history. You can adjust it anytime."}
      </p>
      {needsProduct && (
        <button className="text-sm text-plum hover:text-plum/80 font-medium inline-flex items-center gap-1">
          Add product details <ArrowRightIcon className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}
