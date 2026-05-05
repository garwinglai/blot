"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";

export default function ShopifyConnectBanner({ mismatch, connectedShop, detectedShop }) {
  const { openPanel } = useWorkspace();

  const headline = mismatch ? "Different Shopify store" : "Shopify detected";
  const subline = mismatch
    ? `${detectedShop} differs from ${connectedShop}. Connect to import this store.`
    : "Import products, revenue, and audience data.";

  return (
    <div className="w-1/2 ml-auto min-w-[320px] flex items-center justify-between gap-4 bg-plum/10 rounded-xl px-4 py-3">
      <div className="min-w-0">
        <p className="text-sm font-medium text-ink">{headline}</p>
        <p className="text-xs text-slate mt-0.5 truncate">{subline}</p>
      </div>
      <button
        type="button"
        onClick={() => openPanel("settings")}
        className="text-sm font-medium text-ink underline underline-offset-4 decoration-silver hover:decoration-ink transition-colors shrink-0"
      >
        Connect Shopify
      </button>
    </div>
  );
}
