"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";

export default function ShopifyConnectBanner({ mismatch, connectedShop, detectedShop }) {
  const { openPanel } = useWorkspace();

  const headline = mismatch ? "Different Shopify store" : "Shopify detected";
  const subline = mismatch
    ? `${detectedShop} differs from ${connectedShop}. Connect to import this store.`
    : "Import products, revenue, and audience data.";

  return (
    <div className="w-full flex items-start gap-6">
      <div className="flex-1 min-w-0" aria-hidden />
      <div className="flex-1 min-w-0 flex items-center justify-between gap-3 bg-plum/10 rounded-md px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-ink">{headline}</p>
          <p className="text-[11px] text-slate mt-0.5 break-words">{subline}</p>
        </div>
        <button
          type="button"
          onClick={() => openPanel("settings")}
          className="text-xs font-medium text-ink underline underline-offset-4 decoration-silver hover:decoration-ink transition-colors shrink-0"
        >
          Connect Shopify
        </button>
      </div>
    </div>
  );
}
