"use client";

function fmtDollars(cents) {
  if (cents == null) return "—";
  if (cents >= 100000) return `$${(cents / 100000).toFixed(1)}k`;
  return `$${Math.round(cents / 100)}`;
}

function fmtPercent(rate) {
  if (rate == null) return "—";
  return `${Math.round(rate * 100)}%`;
}

function deriveStats(vm) {
  if (!vm) return null;
  const econ = vm.economics;
  const cohort = vm.cohort;
  const aov = econ.aovCents;
  const margin = econ.marginPercent;
  // Gross margin per sale, before ad cost. Used inside the "per sale" panel.
  const grossPerSaleCents = aov && margin != null ? Math.round(aov * (margin / 100)) : null;
  // Net profit per sale after CAC. Time-independent unit economic. This is
  // the truthful pair to CAC, and the number the user should compare to LTV.
  const cacCents = econ.targetCpaCents;
  const netProfitPerSaleCents = grossPerSaleCents != null && cacCents != null
    ? grossPerSaleCents - cacCents
    : null;
  return {
    aov,
    margin,
    grossPerSaleCents,
    ltv: cohort.avgLtvCents,
    repeat: cohort.repeatRate,
    cacCents,
    netProfitPerSaleCents,
  };
}

// Two grouped panels. "Per sale" relates the 3 numbers that come from product
// economics. "Per customer" relates the 2 numbers that come from cohort
// behavior. The plan target sits underneath as a thin row, derived from the
// two panels together. Reading top-to-bottom now follows a story:
// "this is the product → this is the customer → here's what we're aiming for".
export default function StatsGrid({ vm }) {
  return (
    <div className="space-y-3">
      <StatsPanels vm={vm} />
      <PlanTargetRow vm={vm} />
    </div>
  );
}

// Per sale + Per customer panels. Empty-state when no cohort.
export function StatsPanels({ vm }) {
  const s = deriveStats(vm);
  if (!s) return null;
  // Treat null OR 0 LTV as "no cohort data yet". The empty-state panel
  // teaches the user what they unlock by connecting Shopify, rather than
  // showing a misleading "$0 / 0%" pair.
  const hasCohort = s.ltv != null && s.ltv > 0;

  return (
    <div className="grid grid-cols-2 gap-3">
      <Panel label="Per sale">
        <Row label="Order value" value={fmtDollars(s.aov)} />
        <Row label="Margin" value={fmtPercent(s.margin != null ? s.margin / 100 : null)} />
        <Row label="Gross per sale" value={fmtDollars(s.grossPerSaleCents)} />
      </Panel>
      {hasCohort ? (
        <Panel label="Per customer">
          <Row label="Lifetime value" value={fmtDollars(s.ltv)} />
          <Row label="Buy again" value={fmtPercent(s.repeat)} />
        </Panel>
      ) : (
        <EmptyCohortPanel />
      )}
    </div>
  );
}

// CAC + Profit-per-sale strip. Tends to duplicate the verdict in the Direct
// and Equation variants — surface only when verdict doesn't already carry
// these numbers (Glance / Headline variants).
export function PlanTargetRow({ vm }) {
  const s = deriveStats(vm);
  if (!s) return null;
  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-3 flex items-center justify-between gap-4">
      <div className="min-w-0">
        <p className="text-[10px] uppercase tracking-wide text-slate">Plan target</p>
        <p className="text-[12px] text-ink/70 leading-snug mt-0.5">
          Pay no more than this to acquire a customer. Net profit holds on every sale.
        </p>
      </div>
      <div className="text-right shrink-0">
        <p className="text-[20px] font-semibold text-ink leading-none">{fmtDollars(s.cacCents)}</p>
        <p className="text-[10px] uppercase tracking-wide text-slate mt-1">Cost to acquire</p>
      </div>
      <div className="w-px h-10 bg-slate/15 shrink-0" />
      <div className="text-right shrink-0">
        <p className="text-[20px] font-semibold text-plum leading-none">{fmtDollars(s.netProfitPerSaleCents)}</p>
        <p className="text-[10px] uppercase tracking-wide text-slate mt-1">Profit per sale</p>
      </div>
    </div>
  );
}

function Panel({ label, children }) {
  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-3">
      <p className="text-[10px] uppercase tracking-wide text-slate mb-2">{label}</p>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function EmptyCohortPanel() {
  return (
    <div className="rounded-xl border border-slate/15 border-dashed bg-paper px-4 py-3 flex flex-col">
      <p className="text-[10px] uppercase tracking-wide text-slate mb-1.5">Per customer</p>
      <p className="text-[12px] text-ink/60 leading-relaxed">
        Connect Shopify to factor in customer LTV and repeat rate. They often justify a higher CAC.
      </p>
    </div>
  );
}

function Row({ label, value, accent }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-[12px] text-ink/65">{label}</span>
      <span className={`text-[12px] font-medium tabular-nums ${accent ? "text-plum/85" : "text-ink/85"}`}>{value}</span>
    </div>
  );
}
