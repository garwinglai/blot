"use client";

// Right-rail intake summary. Mirrors what the user selected during intake so
// they can scan inputs without leaving the plan. UI shell — values fall back
// to "—" when the underlying field isn't available yet.
export default function IntakeSummaryCard({ vm, v5, brandKit }) {
  const dailyDollars = vm?.dailyCents != null ? Math.round(vm.dailyCents / 100) : null;
  const duration = vm?.durationDays;
  const productName = vm?.product?.name || vm?.campaign?.product || null;
  const productPrice = vm?.product?.price_cents != null ? Math.round(vm.product.price_cents / 100) : null;
  const margin = vm?.product?.margin_pct;
  const audienceCount = v5?.audienceAdSets?.length || vm?.audiences?.length || null;
  const industry = brandKit?.business?.industry;
  const landingPage = vm?.product?.url || brandKit?.business?.website;

  const rows = [
    { label: "Goal", value: vm?.campaign?.objective || "Sales" },
    { label: "Budget", value: dailyDollars != null ? `$${dailyDollars}/day${duration ? ` · ${duration}d` : ""}` : "—" },
    { label: "Product", value: productName ? `${productName}${productPrice ? ` · $${productPrice}` : ""}` : "—" },
    { label: "Margin", value: margin != null ? `${margin}%` : "—" },
    { label: "Audiences", value: audienceCount ? `${audienceCount} group${audienceCount === 1 ? "" : "s"}` : "—" },
    { label: "Region", value: vm?.targeting?.region_label || "—" },
    { label: "Industry", value: industry || "—" },
    { label: "Landing page", value: landingPage ? hostOf(landingPage) : "—" },
  ];

  return (
    <div className="rounded-xl border border-slate/10 bg-paper px-4 py-3.5">
      <h3 className="text-[11px] font-semibold text-slate/60 mb-3 uppercase tracking-wide">Intake</h3>
      <dl className="space-y-2">
        {rows.map((row) => (
          <div key={row.label} className="flex items-baseline justify-between gap-3">
            <dt className="text-[12px] text-slate/70 shrink-0">{row.label}</dt>
            <dd className="text-[12px] text-ink font-medium text-right truncate min-w-0">{row.value}</dd>
          </div>
        ))}
      </dl>
      <button type="button" className="mt-3.5 text-[12px] text-plum hover:text-plum/80 font-medium">
        Edit intake →
      </button>
    </div>
  );
}

function hostOf(url) {
  try { return new URL(url).host.replace(/^www\./, ""); } catch { return url; }
}
