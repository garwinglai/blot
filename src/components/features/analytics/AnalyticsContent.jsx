"use client";

import { useIntegrations } from "@/hooks";
import ShopifyWebAnalyticsSection from "./ShopifyWebAnalyticsSection";
import ShopifyRevenueSection from "./ShopifyRevenueSection";
import MetaFunnelSection from "./MetaFunnelSection";

export default function AnalyticsContent() {
  const { integrations, loading } = useIntegrations();

  const hasShopify = integrations.some((i) => i.platform === "shopify");
  const hasMeta = integrations.some((i) => i.platform === "meta" && !i.metadata?.needs_reconnection);

  if (loading) {
    return <LoadingSkeleton />;
  }

  if (!hasShopify && !hasMeta) {
    return <EmptyState />;
  }

  return (
    <div className="flex flex-col gap-6 pb-6">
      {hasShopify && <ShopifyWebAnalyticsSection />}
      {hasShopify && <ShopifyRevenueSection />}
      {hasMeta && <MetaFunnelSection />}
      {!hasShopify && <ConnectCTA platform="shopify" />}
      {!hasMeta && <ConnectCTA platform="meta" />}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center">
      <p className="text-sm text-slate mb-4">
        Connect your platforms to see analytics here.
      </p>
      <div className="flex flex-col gap-3 w-full max-w-xs">
        <ConnectCTA platform="shopify" />
        <ConnectCTA platform="meta" />
      </div>
    </div>
  );
}

function ConnectCTA({ platform }) {
  const label = platform === "shopify" ? "Shopify" : "Meta Ads";

  return (
    <a
      href="/settings?tab=integrations"
      className="flex items-center gap-3 p-3 rounded-lg border border-dashed border-slate/30 hover:border-plum/50 hover:bg-plum/5 transition-colors"
    >
      <div className="w-8 h-8 rounded-md bg-slate/10 flex items-center justify-center text-xs font-medium text-slate">
        {label[0]}
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-sm font-medium text-ink">Connect {label}</p>
        <p className="text-xs text-slate">
          {platform === "shopify"
            ? "See revenue, orders, and traffic data"
            : "See post-click conversion funnel"}
        </p>
      </div>
    </a>
  );
}

function LoadingSkeleton() {
  return (
    <div className="flex flex-col gap-4 pb-6">
      {[1, 2, 3].map((i) => (
        <div key={i} className="h-24 rounded-lg bg-slate/10 animate-pulse" />
      ))}
    </div>
  );
}
