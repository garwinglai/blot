"use client";

import { useShopifyOverview } from "@/hooks/shopify/useShopifyOverview";

export default function ShopifyRevenueSection() {
  const { revenue, orderCount, aov, currency, recentOrders, unavailable, isLoading, error } = useShopifyOverview();

  if (unavailable) {
    return (
      <div className="rounded-lg border border-slate/15 p-3">
        <h3 className="text-sm font-medium text-ink mb-3">Revenue &amp; Orders</h3>
        <p className="text-xs text-slate">
          Revenue data requires Protected Customer Data access.
          Configure in your Shopify Partner Dashboard.
        </p>
      </div>
    );
  }

  if (isLoading) return <SectionSkeleton />;
  if (error) return <SectionError />;

  return (
    <div className="rounded-lg border border-slate/15 p-3">
      <h3 className="text-sm font-medium text-ink mb-3">Revenue &amp; Orders</h3>
      <RevenueKPIs revenue={revenue} orderCount={orderCount} aov={aov} currency={currency} />
      {recentOrders?.length > 0 && <RecentOrders orders={recentOrders} currency={currency} />}
      {(!recentOrders || recentOrders.length === 0) && (
        <p className="text-xs text-slate mt-3">No orders yet.</p>
      )}
    </div>
  );
}

function RevenueKPIs({ revenue, orderCount, aov, currency }) {
  const symbol = currency === "USD" ? "$" : currency || "$";

  const kpis = [
    { label: "Revenue (30d)", value: `${symbol}${formatMoney(revenue)}` },
    { label: "Orders (30d)", value: String(orderCount || 0) },
    { label: "AOV", value: `${symbol}${formatMoney(aov)}` },
  ];

  return (
    <div className="grid grid-cols-3 gap-2">
      {kpis.map((kpi) => (
        <div key={kpi.label} className="p-2.5 rounded-lg bg-slate/5">
          <p className="text-xs text-slate">{kpi.label}</p>
          <p className="text-base font-semibold text-ink">{kpi.value}</p>
        </div>
      ))}
    </div>
  );
}

function RecentOrders({ orders, currency }) {
  const symbol = currency === "USD" ? "$" : currency || "$";

  return (
    <div className="mt-3">
      <p className="text-xs font-medium text-slate mb-2">Recent Orders</p>
      <div className="space-y-1.5">
        {orders.map((order) => (
          <div key={order.id} className="flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-ink font-medium">#{order.orderNumber}</span>
              <span className="text-slate truncate">{order.customerName || "Guest"}</span>
            </div>
            <span className="text-ink shrink-0">{symbol}{formatMoney(order.total)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function SectionSkeleton() {
  return (
    <div className="rounded-lg border border-slate/15 p-3">
      <h3 className="text-sm font-medium text-ink mb-3">Revenue &amp; Orders</h3>
      <div className="grid grid-cols-3 gap-2">
        {[1, 2, 3].map((i) => (
          <div key={i} className="h-14 rounded-lg bg-slate/10 animate-pulse" />
        ))}
      </div>
    </div>
  );
}

function SectionError() {
  return (
    <div className="rounded-lg border border-slate/15 p-3">
      <h3 className="text-sm font-medium text-ink mb-3">Revenue &amp; Orders</h3>
      <p className="text-xs text-slate">Unable to load store data. Try again later.</p>
    </div>
  );
}

function formatMoney(n) {
  if (n == null) return "0.00";
  return Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
