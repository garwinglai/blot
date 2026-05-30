"use client";

function fmtDollars(cents) {
  if (cents == null) return null;
  if (cents >= 100000) return `$${(cents / 1000).toFixed(0)}k`;
  return `$${Math.round(cents / 100).toLocaleString()}`;
}

const META_LEARNING_FLOOR_PER_WEEK = 50;
const LTV_CAC_RATIO_VIABLE = 1.5;

function deriveVerdict(vm) {
  if (!vm) return null;
  const econ = vm.economics;
  const aov = econ.aovCents;
  const margin = econ.marginPercent;
  const cac = econ.targetCpaCents;
  const weekly = econ.projectedWeeklyConversions;
  const ltv = vm.cohort?.avgLtvCents || null;
  if (!aov || margin == null || !cac || !weekly) return null;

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

  return {
    verdict, grossPerSaleCents, profitPerSaleCents, cac, aov, margin,
    ltv, ltvCacRatio, ltvJustified, headroomPct, weekly, volumeSufficient,
  };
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

function tierDot(v) {
  if (v.verdict === "green") return "bg-plum";
  return "bg-apricot";
}

// One-line action that captures the single most important next step. Nothing
// to do for green plans (they're already on the path).
function shortAction(v) {
  if (v.verdict === "green") return null;
  if (v.ltvJustified) return `Watch CAC. If it climbs above ${fmtDollars(Math.round(v.ltv / LTV_CAC_RATIO_VIABLE))}, the LTV math breaks.`;
  if (v.profitPerSaleCents > 0 && v.profitPerSaleCents <= v.grossPerSaleCents * 0.15) {
    const targetGross = Math.round(v.cac / 0.6);
    const priceGap = Math.round((targetGross - v.grossPerSaleCents) / 100);
    return `Raise price by about $${priceGap} to clear healthier profit per sale.`;
  }
  if (!v.volumeSufficient && v.profitPerSaleCents > 0) return "Raise daily budget so Meta exits learning faster (50 sales per week minimum).";
  if (v.ltv && v.ltv < v.cac) return `Raise price so each customer covers ad cost. Currently CAC ${fmtDollars(v.cac)} > LTV ${fmtDollars(v.ltv)}.`;
  return `Raise price or lower CAC to close the ${fmtDollars(Math.abs(v.profitPerSaleCents))} gap per sale.`;
}

// ── Variants ────────────────────────────────────────────────────────────

function Glance({ v }) {
  return (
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
      <span className={v.profitPerSaleCents >= 0 ? "text-ink/80" : "text-ink/80"}>
        <strong className={v.profitPerSaleCents >= 0 ? "text-plum" : "text-apricot"}>{fmtDollars(v.profitPerSaleCents)}</strong> profit
      </span>
    </div>
  );
}

function Headline({ v }) {
  const text = v.verdict === "green"
    ? "Your unit economics are strong."
    : v.verdict === "amber"
      ? (v.ltvJustified ? "Tight on first sale. LTV covers it." : "Your margins are tight.")
      : "Your margins won't cover ad costs.";
  return <p className="text-[15px] leading-snug font-medium text-ink">{text}</p>;
}

function Equation({ v }) {
  const sign = v.profitPerSaleCents >= 0 ? "" : "−";
  const profitAbs = fmtDollars(Math.abs(v.profitPerSaleCents));
  return (
    <div>
      <p className="text-[15px] leading-snug text-ink">
        <strong>{fmtDollars(v.grossPerSaleCents)}</strong> gross
        <span className="text-slate/60 mx-1.5">−</span>
        <strong>{fmtDollars(v.cac)}</strong> CAC
        <span className="text-slate/60 mx-1.5">=</span>
        <strong className={v.profitPerSaleCents >= 0 ? "text-plum" : "text-apricot"}>{sign}{profitAbs}</strong>
        <span className="text-ink/70"> profit per sale.</span>
      </p>
      <p className="text-[12px] text-ink/65 mt-1">
        {TIER_LABEL[v.verdict]} margin. {Math.round(v.weekly)} sales per week projected.
      </p>
    </div>
  );
}

function Direct({ v }) {
  const action = shortAction(v);
  return (
    <div>
      <p className="text-[15px] leading-snug font-medium text-ink">
        {TIER_LABEL[v.verdict]} margin.{" "}
        <span className="text-ink/70 font-normal">
          {fmtDollars(v.profitPerSaleCents)} profit per sale.
        </span>
      </p>
      {action && (
        <p className="text-[13px] text-ink/75 mt-1.5 leading-relaxed">{action}</p>
      )}
    </div>
  );
}

function ActionLed({ v }) {
  const dot = tierDot(v);
  const showRecommendations = v.verdict !== "green";

  const facts = [
    `${fmtDollars(v.grossPerSaleCents)} gross per sale.`,
    `${fmtDollars(v.cac)} to acquire each customer.`,
    v.profitPerSaleCents > 0
      ? `Net ${fmtDollars(v.profitPerSaleCents)} profit per sale.`
      : v.profitPerSaleCents === 0
        ? "You break even on each sale."
        : v.ltvJustified
          ? `Loses ${fmtDollars(Math.abs(v.profitPerSaleCents))} per sale, but LTV (${fmtDollars(v.ltv)}) covers it on the next order.`
          : `Losing ${fmtDollars(Math.abs(v.profitPerSaleCents))} per sale.`,
  ];

  return (
    <div>
      <p className="text-[15px] leading-snug font-medium text-ink">{setupHeadline(v)}</p>
      <ul className="mt-2 space-y-1">
        {facts.map((text, i) => (
          <li key={i} className="flex items-start gap-2.5 text-[13px] text-ink/80 leading-relaxed">
            <span className={`${dot} w-1 h-1 rounded-full mt-2 shrink-0`} />
            <span>{text}</span>
          </li>
        ))}
      </ul>
      {showRecommendations && (
        <>
          <p className="text-[10px] uppercase tracking-wide text-slate mt-3 mb-1.5">What you can do to get to profitability</p>
          <ul className="space-y-1">
            {recommendations(v).map((text, i) => (
              <li key={i} className="flex items-start gap-2.5 text-[13px] text-ink/75 leading-relaxed">
                <span className={`${dot} w-1 h-1 rounded-full mt-2 shrink-0`} />
                <span>{text}</span>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}

function setupHeadline(v) {
  if (v.verdict === "green") return "Your unit economics are strong.";
  if (v.verdict === "red" && v.ltv && v.ltv < v.cac) return "Each customer costs more than they're worth.";
  if (v.verdict === "red" && !v.volumeSufficient) return "Your budget is too low for Meta to learn.";
  if (v.verdict === "red") return "Your margins won't cover ad costs.";
  if (v.ltvJustified) return "Tight on first sale, but customer LTV pays you back.";
  if (!v.volumeSufficient) return "Your margins work, but volume is tight.";
  return "Your budget and margins are tight.";
}

function recommendations(v) {
  if (v.ltvJustified) {
    return [
      `Watch CAC closely. If it climbs above ${fmtDollars(Math.round(v.ltv / LTV_CAC_RATIO_VIABLE))}, the LTV math stops working.`,
      "Strong retention is your safety net. If repeat rate dips, kill the plan early.",
      "Run anyway. CPA usually drops 20-30% after Meta's learning phase.",
    ];
  }
  if (v.profitPerSaleCents > 0 && v.profitPerSaleCents <= v.grossPerSaleCents * 0.15) {
    const targetGross = Math.round(v.cac / 0.6);
    const priceGap = Math.round((targetGross - v.grossPerSaleCents) / 100);
    return [
      `Raise your product price by about $${priceGap} to widen profit per sale.`,
      "Run anyway. CPA usually drops 20-30% after Meta's learning phase.",
      "Test for 7 days, then decide before scaling spend.",
    ];
  }
  if (!v.volumeSufficient && v.profitPerSaleCents > 0) {
    return [
      "Raise daily budget so Meta exits learning phase faster. Aim for at least 50 sales per week.",
      "Switch to a cheaper optimization event (add-to-cart instead of purchase) for more signals.",
      "Run anyway and accept slower learning.",
    ];
  }
  if (v.verdict === "red" && v.ltv && v.ltv < v.cac) {
    return [
      "Raise product price OR margin so each customer pays back the ad cost.",
      "Cut spend to $200/day to test cheaply without large losses.",
      "Try a different acquisition channel. Paid Meta isn't the right play here yet.",
    ];
  }
  return [
    "Raise your product price to widen margin per sale.",
    "Run anyway as a learning test. You'll know in 7 days whether CPA settles in your range.",
    "Consider lowering daily budget to limit downside while you gather data.",
  ];
}

const VARIANTS = {
  "glance": Glance,
  "headline": Headline,
  "equation": Equation,
  "direct": Direct,
  "action-led": ActionLed,
};

export default function VerdictCard({ vm, variant = "direct" }) {
  const v = deriveVerdict(vm);
  if (!v) return null;
  const Variant = VARIANTS[variant] || Direct;

  return (
    <div className={`pl-3 border-l-2 ${ACCENT[v.verdict]}`}>
      <Variant v={v} />
      <p className="text-[11px] text-slate/65 mt-2 leading-relaxed">
        Estimated. Updates with real data after launch.
      </p>
    </div>
  );
}
