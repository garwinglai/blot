"use client";

// Glance verdict — one-line scannable view: tier badge plus three numbers
// (gross, CAC, profit per sale). Plus a quiet provenance line. The colored
// left bar carries the tier signal.
//
// v5 path (`v5` prop carries dashboard.v5): reads
// hypothesis.profitability_verdict + hypothesis.expected_unit_economics
// directly. State maps to verdict tier: strong→green, tight→amber,
// weak→red. v4 path unchanged when v5 prop absent.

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

// State → verdict tier mapping (master Section 3 profitability_verdict.state).
const STATE_TO_VERDICT = { strong: "green", tight: "amber", weak: "red" };

function deriveV5Verdict(v5) {
  const pv = v5?.hypothesis?.profitability_verdict;
  const econ = v5?.hypothesis?.expected_unit_economics;
  if (!pv || !econ) return null;
  return {
    verdict: STATE_TO_VERDICT[pv.state] || "amber",
    grossPerSaleCents: econ.gross_per_sale_cents ?? null,
    profitPerSaleCents: econ.expected_profit_per_sale_cents ?? null,
    cac: econ.target_cpa_cents ?? null,
    reasoning: pv.reasoning || null,
  };
}

export default function VerdictCard({ vm, v5 }) {
  const v = v5 ? deriveV5Verdict(v5) : deriveVerdict(vm);
  if (!v) return null;

  return (
    <div className={`pl-3 border-l-2 ${ACCENT[v.verdict]}`}>
      <div className="flex items-baseline gap-2 flex-wrap text-[13px]">
        <span className={`text-[10px] font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded ${v.verdict === "green" ? "bg-plum/15 text-plum" : "bg-apricot/20 text-coal"}`}>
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
      {v.reasoning && (
        <p className="text-[12px] text-ink/65 mt-1.5 leading-relaxed">{v.reasoning}</p>
      )}

      {/* Red verdict → surface the three levers a user can actually pull.
          Generic by design — the plan brief shows projected math; this just
          names the recoverable knobs. Users with red verdicts see this every
          time so the framing is consistent across products. */}
      {v.verdict === "red" && (
        <div className="mt-2.5 space-y-1">
          <p className="text-[11px] font-medium text-ink/70">To make this profitable, consider:</p>
          <ul className="space-y-0.5">
            <li className="text-[11px] text-ink/65 leading-snug">
              <span className="text-ink/85 font-medium">Raise AOV</span> — bundle, upsell at checkout, or shift the campaign to a higher-priced product
            </li>
            <li className="text-[11px] text-ink/65 leading-snug">
              <span className="text-ink/85 font-medium">Improve creative or landing</span> — better hooks lift CTR; faster, clearer landing pages lift CVR
            </li>
            <li className="text-[11px] text-ink/65 leading-snug">
              <span className="text-ink/85 font-medium">Reconsider this campaign</span> — at projected industry CPA your unit economics don&apos;t support paid acquisition for this product
            </li>
          </ul>
        </div>
      )}

      <p className="text-[11px] text-slate/65 mt-2 leading-relaxed">
        Estimated. Updates with real data after launch.
      </p>
    </div>
  );
}
