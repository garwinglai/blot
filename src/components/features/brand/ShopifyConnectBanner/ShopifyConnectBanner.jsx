"use client";

import { useWorkspace } from "@/contexts/WorkspaceContext";

export default function ShopifyConnectBanner({ mismatch, connectedShop, detectedShop }) {
  const { openPanel } = useWorkspace();

  const headline = mismatch ? "Different Shopify store" : "Shopify detected";
  const subline = mismatch
    ? `${detectedShop} differs from ${connectedShop}.`
    : "Import products, revenue, audience.";

  return (
    <div className="w-full flex items-center justify-between gap-3 rounded-md bg-silver/15 px-3 py-2">
      <p className="text-xs text-ink min-w-0 truncate">
        <span className="font-medium">{headline}</span>
        <span className="text-slate"> · {subline}</span>
      </p>
      <button
        type="button"
        onClick={() => openPanel("settings", { tab: "integrations" })}
        className="text-xs font-medium text-ink underline underline-offset-4 decoration-silver hover:decoration-ink transition-colors shrink-0"
      >
        Connect Shopify
      </button>
    </div>
  );
}
