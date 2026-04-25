"use client";

const OBJECTIVE_LABELS = {
  SALES: "purchases",
  LEADS: "leads",
  TRAFFIC: "traffic",
  AWARENESS: "awareness",
  ENGAGEMENT: "engagement",
};

const OPT_REASON_LABELS = {
  sufficient_volume: "your budget supports enough events for Meta to learn",
  budget_supports_learning: "your budget supports enough events for Meta to learn",
  insufficient_purchase_volume: "your budget doesn't support enough purchases, so we're using a cheaper event with more signal",
  fallback: "this gives Meta the most data to optimize with",
};

const AUDIENCE_REASON_LABELS = {
  broad_only: "Starting fresh with new audiences",
  lookalike_viable: "Your customer list matched enough people to build a lookalike",
  retargeting_viable: "Enough site visitors to re-engage with retargeting",
  full_funnel: "Budget supports cold, lookalike, and retargeting",
};

export default function StrategySection({ data, dashboard }) {
  const dw = data?.decision_whys;
  if (!dw) return null;

  return (
    <div className="space-y-5">
      <h3 className="text-sm font-medium text-ink">What Blot decided</h3>

      {/* Objective */}
      {dw.objective && (
        <StrategyBlock title="Objective">
          <ObjectiveParagraph dw={dw} />
        </StrategyBlock>
      )}

      {/* Audience structure */}
      {dw.audience && (
        <StrategyBlock title="Audience">
          <AudienceParagraph dw={dw} data={data} />
        </StrategyBlock>
      )}

      {/* Campaign structure (Phase 4B) */}
      {data?.structure_decision && (
        <StrategyBlock title="Structure">
          <StructureParagraph data={data} />
        </StrategyBlock>
      )}

      {/* Budget rationale */}
      {dashboard && (
        <StrategyBlock title="Budget">
          <BudgetParagraph dw={dw} dashboard={dashboard} data={data} />
        </StrategyBlock>
      )}
    </div>
  );
}

function StrategyBlock({ title, children }) {
  return (
    <div>
      <p className="text-[12px] font-medium text-slate uppercase tracking-wide mb-1">{title}</p>
      <div className="text-[14px] text-ink/80 leading-relaxed">{children}</div>
    </div>
  );
}

function ObjectiveParagraph({ dw }) {
  const obj = dw.objective;
  const opt = dw.optimization_event;
  const label = OBJECTIVE_LABELS[obj.chosen] || obj.chosen?.toLowerCase();

  let sentence = `Optimizing for ${label}`;
  if (obj.weekly_events_projected) {
    sentence += ` — your budget supports ~${obj.weekly_events_projected} ${label} per week`;
  }
  sentence += ".";

  // Optimization event switch explanation
  let optNote = null;
  if (opt?.switched_from_purchase) {
    optNote = `We switched from purchases to add-to-cart: your budget supports ~${opt.weekly_events_purchase} purchases/week but ~${opt.weekly_events_atc} add-to-carts, giving Meta more data to learn from.`;
  }

  return (
    <>
      <p>{sentence}</p>
      {optNote && <p className="mt-1 text-[13px] text-ink/60">{optNote}</p>}
    </>
  );
}

function AudienceParagraph({ dw, data }) {
  const aud = dw.audience;
  const split = dw.budget_split;
  const adSets = data?.ad_sets || [];

  const parts = [];
  if (split?.cold_pct > 0) parts.push(`${split.cold_pct}% finding new customers`);
  if (split?.lookalike_pct > 0) {
    const matchCount = aud.lookalike_match_count;
    parts.push(`${split.lookalike_pct}% reaching people like your ${matchCount ? `${matchCount.toLocaleString()} matched` : ""} customers`);
  }
  if (split?.retargeting_pct > 0) parts.push(`${split.retargeting_pct}% re-engaging site visitors`);

  const count = aud.ad_set_count || adSets.length || 1;
  const reason = AUDIENCE_REASON_LABELS[aud.reason] || AUDIENCE_REASON_LABELS[split?.reason] || "";

  return (
    <>
      <p>
        {count} ad set{count > 1 ? "s" : ""}.{" "}
        {parts.length > 0 ? parts.join(", ") + "." : ""}
      </p>
      {reason && <p className="mt-1 text-[13px] text-ink/60">{reason}.</p>}
    </>
  );
}

function StructureParagraph({ data }) {
  const sd = data.structure_decision;
  const campaigns = data.campaigns || [];
  if (sd.structure === "ABO_CBO" && campaigns.length > 1) {
    const test = campaigns.find((c) => c.campaign_role === "test");
    const scale = campaigns.find((c) => c.campaign_role === "scale");
    return (
      <p>
        {test?.budget_pct}% testing + {scale?.budget_pct}% scaling.{" "}
        Testing campaign finds what works, scaling campaign spends on winners.
      </p>
    );
  }
  return <p>{sd.reasoning}</p>;
}

function BudgetParagraph({ dw, dashboard, data }) {
  const { dailyDollars, durationDays, totalSpendCents } = dashboard;
  const totalDollars = Math.round(totalSpendCents / 100);
  const predictions = data?.predictions;
  const cpaCents = predictions?.breakEvenCpaCents || dashboard?.targetCpaCents;
  const eventName = OBJECTIVE_LABELS[data?.objective] || "conversions";

  let sentence = `$${dailyDollars}/day for ${durationDays} days = $${totalDollars} total.`;
  if (cpaCents && predictions?.projectedConversions) {
    sentence += ` That's enough for ~${predictions.projectedConversions} ${eventName} at a projected $${Math.round(cpaCents / 100)} each.`;
  }

  return <p>{sentence}</p>;
}
