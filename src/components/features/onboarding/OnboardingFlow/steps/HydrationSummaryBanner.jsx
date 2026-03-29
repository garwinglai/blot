"use client";

export default function HydrationSummaryBanner({ shopifyHydrate, shopifyData }) {
  const { status, progress, result, error, startHydration } = shopifyHydrate;

  if (status === "hydrating") {
    return (
      <div className="rounded-lg border border-silver/40 p-4 space-y-2">
        <div className="flex items-center gap-2 text-sm font-medium text-ink">
          <div className="w-3.5 h-3.5 border-2 border-plum border-t-transparent rounded-full animate-spin shrink-0" />
          Importing Shopify data...
        </div>
        {progress.map((p) => (
          <div key={p.step} className="flex items-center gap-2 text-xs text-slate pl-5">
            {p.done ? <CheckIcon /> : <SpinnerIcon />}
            {p.status}
          </div>
        ))}
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="rounded-lg border border-apricot/30 bg-apricot/5 p-4">
        <p className="text-sm text-apricot mb-2">{error || "Could not import Shopify data."}</p>
        <button onClick={startHydration} className="text-xs text-plum hover:text-plum/80 font-medium transition-colors">
          Retry
        </button>
      </div>
    );
  }

  // Live stream result
  if (status === "done" && result) {
    return <SummaryBanner parts={buildPartsFromResult(result, shopifyData)} />;
  }

  // DB fallback (page refresh — hydration already completed)
  if (status === "idle" && shopifyData) {
    return <SummaryBanner parts={buildPartsFromDB(shopifyData)} />;
  }

  return null;
}

function buildPartsFromResult(result, shopifyData) {
  const parts = [];
  const selected = shopifyData?.products?.filter((p) => p.selected_for_import) || [];
  const productCount = selected.length || result.products?.count;
  if (productCount) parts.push(`${productCount} products`);
  if (result.revenue?.revenue != null) {
    const rev = result.revenue.revenue;
    parts.push(rev >= 1000 ? `$${(rev / 1000).toFixed(1)}k revenue (30d)` : `$${Math.round(rev)} revenue (30d)`);
  }
  if (result.traffic?.sources && !result.traffic.unavailable) {
    const count = Array.isArray(result.traffic.sources) ? result.traffic.sources.length : 0;
    if (count > 0) parts.push(`${count} traffic sources`);
  }
  return parts;
}

function buildPartsFromDB(data) {
  const parts = [];
  const selected = data.products?.filter((p) => p.selected_for_import) || [];
  const productCount = selected.length || data.products?.length || 0;
  if (productCount) parts.push(`${productCount} products`);
  if (data.revenue?.monthly_revenue_cents != null) {
    const rev = data.revenue.monthly_revenue_cents / 100;
    parts.push(rev >= 1000 ? `$${(rev / 1000).toFixed(1)}k revenue (30d)` : `$${Math.round(rev)} revenue (30d)`);
  }
  if (data.traffic?.traffic_sources && Array.isArray(data.traffic.traffic_sources)) {
    if (data.traffic.traffic_sources.length > 0) parts.push(`${data.traffic.traffic_sources.length} traffic sources`);
  }
  return parts;
}

function SummaryBanner({ parts }) {
  if (parts.length === 0) return null;
  return (
    <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 flex items-center gap-2">
      <CheckIcon className="text-emerald-500" />
      <span className="text-sm text-emerald-700">{parts.join(" · ")}</span>
    </div>
  );
}

function CheckIcon({ className = "text-emerald-500" }) {
  return (
    <svg className={`w-4 h-4 shrink-0 ${className}`} fill="currentColor" viewBox="0 0 20 20">
      <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
    </svg>
  );
}

function SpinnerIcon() {
  return <div className="w-3 h-3 border border-slate/30 border-t-transparent rounded-full animate-spin shrink-0" />;
}
