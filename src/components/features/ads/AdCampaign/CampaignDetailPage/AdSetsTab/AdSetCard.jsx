"use client";

import { formatCurrency, FrequencyBadge, FlowBar, MetricStat, objectiveHeadline } from "../shared";

// "Custom audience · US · 25–45" — the audience type up front, since the whole
// reason there are multiple ad sets is usually audience testing.
function audienceDescriptor(t) {
  if (!t) return null;
  const parts = [];
  if (t.customAudiences?.length) parts.push("Custom audience");
  else if (t.flexibleSpec?.length) {
    const interests = t.flexibleSpec
      .flatMap((s) => s.interests || [])
      .map((i) => i.name)
      .filter(Boolean);
    parts.push(interests.length ? `Interests: ${interests.slice(0, 2).join(", ")}` : "Detailed targeting");
  } else parts.push("Broad");

  const loc = (t.locations || []).map((l) => l.value || l.name || l.key).filter(Boolean)[0];
  if (loc) parts.push(loc);
  parts.push(`${t.ageMin ?? 18}–${t.ageMax ?? 65}`);
  return parts.join(" · ");
}

function formatBudget(adset) {
  if (adset.dailyBudget) return `${formatCurrency(adset.dailyBudget)}/day`;
  if (adset.lifetimeBudget) return `${formatCurrency(adset.lifetimeBudget)} total`;
  return "Campaign"; // CBO — budget lives at the campaign level
}

function healthBadge(adset) {
  if (adset.hasIssues) return { label: "Issue", tone: "text-apricot-deep" };
  if (adset.isLearning) {
    return {
      label: adset.learningStatus === "LEARNING_LIMITED" ? "Learning limited" : "Learning",
      tone: "text-slate",
    };
  }
  return null;
}

function StatusPill({ status }) {
  const active = status === "Active";
  return (
    <span className={`flex items-center gap-1.5 text-xs font-medium ${active ? "text-sage" : "text-slate"}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${active ? "bg-sage" : "bg-slate/40"}`} />
      {status}
    </span>
  );
}

export default function AdSetCard({ adset, isTop, objective }) {
  const { insights } = adset;
  const headline = objectiveHeadline(insights, objective);
  const descriptor = audienceDescriptor(adset.targeting);
  const badge = healthBadge(adset);

  return (
    <article className="rounded-xl border border-slate/10 bg-card/50 p-5 space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {isTop && <span title="Best cost per result">🏆</span>}
            <h3 className="font-medium text-ink truncate">{adset.name}</h3>
          </div>
          {descriptor && (
            <p className="text-[11px] text-slate/60 mt-0.5 truncate" title={descriptor}>{descriptor}</p>
          )}
        </div>
        <div className="shrink-0 flex items-center gap-3">
          {badge && <span className={`text-[10px] uppercase tracking-wide ${badge.tone}`}>{badge.label}</span>}
          <StatusPill status={adset.status} />
        </div>
      </div>

      <div className="grid grid-cols-4 gap-3">
        <MetricStat label="Spend" value={formatCurrency(insights?.spend)} />
        <MetricStat label="Budget" value={formatBudget(adset)} />
        <MetricStat label={headline.label} value={headline.value} />
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wide text-slate/60 mb-0.5">Frequency</p>
          <FrequencyBadge frequency={insights?.frequency} />
        </div>
      </div>

      <div className="pt-1 border-t border-slate/10">
        <p className="text-[10px] uppercase tracking-wide text-slate/60 pt-3 mb-2">Conversion flow</p>
        <FlowBar insights={insights} objective={objective} />
      </div>
    </article>
  );
}
