"use client";

import { useShopifyAnalytics } from "@/hooks/shopify/useShopifyAnalytics";

export default function ShopifyWebAnalyticsSection() {
  const { traffic, sources, unavailable, isLoading, error } = useShopifyAnalytics();

  if (unavailable) {
    return (
      <Section title="Web Analytics">
        <p className="text-xs text-slate">
          Upgrade to Shopify Basic or higher to see traffic analytics.
        </p>
      </Section>
    );
  }

  if (isLoading) return <SectionSkeleton title="Web Analytics" />;
  if (error) return <SectionError title="Web Analytics" />;

  return (
    <Section title="Web Analytics">
      <TrafficKPIs traffic={traffic} />
      {sources?.length > 0 && <TrafficSources sources={sources} />}
    </Section>
  );
}

function TrafficKPIs({ traffic }) {
  if (!traffic) return null;

  const kpis = [
    { label: "Sessions", value: formatNumber(traffic.sessions) },
    { label: "Page Views", value: formatNumber(traffic.pageviews) },
    { label: "Bounce Rate", value: formatPercent(traffic.bounceRate) },
    { label: "Conversion", value: formatPercent(traffic.conversionRate) },
  ];

  return (
    <div className="grid grid-cols-2 gap-2">
      {kpis.map((kpi) => (
        <div key={kpi.label} className="p-2.5 rounded-lg bg-slate/5">
          <p className="text-xs text-slate">{kpi.label}</p>
          <p className="text-lg font-semibold text-ink">{kpi.value}</p>
        </div>
      ))}
    </div>
  );
}

function TrafficSources({ sources }) {
  const totalSessions = sources.reduce((sum, s) => sum + (s.sessions || 0), 0);

  return (
    <div className="mt-3">
      <p className="text-xs font-medium text-slate mb-2">Traffic Sources</p>
      <div className="space-y-1.5">
        {sources.slice(0, 6).map((source) => (
          <div key={source.source} className="flex items-center justify-between text-xs">
            <span className="text-ink capitalize">{source.source || "Unknown"}</span>
            <div className="flex items-center gap-2">
              <span className="text-slate">{formatNumber(source.sessions)}</span>
              <span className="text-slate/60 w-10 text-right">
                {totalSessions ? Math.round((source.sessions / totalSessions) * 100) : 0}%
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div className="rounded-lg border border-slate/15 p-3">
      <h3 className="text-sm font-medium text-ink mb-3">{title}</h3>
      {children}
    </div>
  );
}

function SectionSkeleton({ title }) {
  return (
    <div className="rounded-lg border border-slate/15 p-3">
      <h3 className="text-sm font-medium text-ink mb-3">{title}</h3>
      <div className="grid grid-cols-2 gap-2">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="h-14 rounded-lg bg-slate/10 animate-pulse" />
        ))}
      </div>
    </div>
  );
}

function SectionError({ title }) {
  return (
    <div className="rounded-lg border border-slate/15 p-3">
      <h3 className="text-sm font-medium text-ink mb-3">{title}</h3>
      <p className="text-xs text-slate">Unable to load traffic data. Try again later.</p>
    </div>
  );
}

function formatNumber(n) {
  if (n == null) return "0";
  return n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);
}

function formatPercent(n) {
  if (n == null) return "0%";
  return `${(n * 100).toFixed(1)}%`;
}
