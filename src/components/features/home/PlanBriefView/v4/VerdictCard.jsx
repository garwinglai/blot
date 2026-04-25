"use client";

// Glance verdict — one-line scannable view: tier badge plus three numbers
// (gross, CAC, profit per sale). Plus a quiet provenance line. The colored
// left bar carries the tier signal.

function fmtDollars(cents) {
  if (cents == null) return "—";
  if (cents >= 100000) return `$${(cents / 1000).toFixed(0)}k`;
  return `$${Math.round(cents / 100).toLocaleString()}`;
}

const META_LEARNING_FLOOR_PER_WEEK = 50;
const LTV_CAC_RATIO_VIABLE = 1.5;

function deriveVerdict(vm) {
  if (!vm) return null;
  const econ = vm.economics;
  const aov = econ?.aovCents;
  const margin = econ?.marginPercent;
  const cac = econ?.targetCpaCents;
  const weekly = econ?.projectedWeeklyConversions;
  const ltv = vm.cohort?.avgLtvCents || null;
  if (!aov || margin == null || !cac || weekly == null) return null;

  const grossPerSaleCents = Math.round(aov * (margin / 100));
  const profitPerSaleCents = grossPerSaleCents - cac;
  const ltvCacRatio = ltv && cac ? ltv / cac : null;
  const headroomPct = grossPerSaleCents > 0 ? Math.round((profitPerSaleCents / grossPerSaleCents) * 100) : 0;
  const volumeSufficient = weekly >= META_LEARNING_FLOOR_PER_WEEK;
  const ltvJustified = profitPerSaleCents < 0 && ltvCacRatio != null && ltvCacRatio >= LTV_CAC_RATIO_VIABLE;

  let verdict = "amber";
  if (profitPerSaleCents > 0 && headroomPct >= 15 && volumeSufficient) verdict = "green";
  else if (profitPerSaleCents < 0 && !ltvJustified) verdict = "red";
  else if (!volumeSufficient && profitPerSaleCents <= 0) verdict = "red";

  return { verdict, grossPerSaleCents, profitPerSaleCents, cac };
}

const ACCENT = {
  green: "border-plum/40",
  amber: "border-apricot/55",
  red: "border-apricot",
};

const TIER_LABEL = {
  green: "Strong",
  amber: "Tight",
  red: "Weak",
};

export default function VerdictCard({ vm }) {
  const v = deriveVerdict(vm);
  if (!v) return null;

  return (
    <div className={`pl-3 border-l-2 ${ACCENT[v.verdict]}`}>
      <div className="flex items-baseline gap-2 flex-wrap text-[13px]">
        <span className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded ${v.verdict === "green" ? "bg-plum/15 text-plum" : "bg-apricot/20 text-ink"}`}>
          {TIER_LABEL[v.verdict]}
        </span>
        <span className="text-ink/80">
          <strong className="text-ink">{fmtDollars(v.grossPerSaleCents)}</strong> gross
        </span>
        <span className="text-slate/40">·</span>
        <span className="text-ink/80">
          <strong className="text-ink">{fmtDollars(v.cac)}</strong> CAC
        </span>
        <span className="text-slate/40">·</span>
        <span className="text-ink/80">
          <strong className={v.profitPerSaleCents >= 0 ? "text-plum" : "text-apricot"}>{fmtDollars(v.profitPerSaleCents)}</strong> profit
        </span>
      </div>
      <p className="text-[11px] text-slate/65 mt-2 leading-relaxed">
        Estimated. Updates with real data after launch.
      </p>
    </div>
  );
}
