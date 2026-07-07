"use client";

import Disclosure from "@/components/ui/Disclosure";

// Plain-language confidence, never the internal grade vocabulary.
const CONF = { high: "won clearly", moderate: "won", low: "edged ahead", directional: "early hint" };

const money = (c) => (c == null ? null : `$${(c / 100).toFixed(2)}`);

function Chip({ children, tone = "slate" }) {
  const tones = {
    proven: "bg-emerald-500/10 text-emerald-700",
    meta: "bg-plum/10 text-plum",
    weak: "bg-slate/10 text-slate",
  };
  return <span className={`inline-block rounded-full px-2 py-0.5 text-[12px] ${tones[tone] || tones.weak}`}>{children}</span>;
}

function EconomicsLine({ economics }) {
  if (!economics) return null;
  const parts = [];
  if (economics.cpa_cents) parts.push(`cost per result ${money(economics.cpa_cents.low)} to ${money(economics.cpa_cents.high)}`);
  if (economics.roas) parts.push(`return ${economics.roas.low.toFixed(1)}x to ${economics.roas.high.toFixed(1)}x`);
  if (!parts.length) return null;
  return <p className="text-[13px] text-ink">Its own past range: {parts.join(", ")}.</p>;
}

/**
 * PriorKnowledge — the collapsible "what this product has done before" block.
 * Presentational: pass the curated priors object (buildPriorKnowledge output).
 * Renders nothing when there are no priors, so callers can drop it in freely.
 */
export default function PriorKnowledge({ priors }) {
  if (!priors || !priors.campaign_count) return null;
  const { creative = {}, economics, config, campaign_count, objective_matched } = priors;
  const scope = objective_matched ? "past campaigns" : "past campaigns on other goals";

  const summary = (
    <div>
      <p className="text-[14px] font-medium text-ink">What this product has done before</p>
      <p className="text-[12px] text-slate mt-0.5">
        Reference from {campaign_count} {scope}. Blot forms its own plan each time.
      </p>
    </div>
  );

  return (
    <Disclosure summary={summary}>
      <div className="space-y-3 pt-1">
        <EconomicsLine economics={economics} />

        {creative.proven?.length > 0 && (
          <div className="space-y-1">
            <p className="text-[12px] text-slate">Angles that have worked</p>
            <div className="flex flex-wrap gap-1.5">
              {creative.proven.map((p) => (
                <Chip key={p.angle} tone="proven">{p.angle} · {CONF[p.confidence] || p.confidence}{p.won_campaigns > 1 ? ` (${p.won_campaigns})` : ""}</Chip>
              ))}
            </div>
          </div>
        )}

        {creative.meta_favored?.length > 0 && (
          <div className="space-y-1">
            <p className="text-[12px] text-slate">Meta keeps favoring these (its pick, not a clean test)</p>
            <div className="flex flex-wrap gap-1.5">
              {creative.meta_favored.map((m) => <Chip key={m.angle} tone="meta">{m.angle}</Chip>)}
            </div>
          </div>
        )}

        {creative.weak?.length > 0 && (
          <div className="space-y-1">
            <p className="text-[12px] text-slate">Underperformed a fair test</p>
            <div className="flex flex-wrap gap-1.5">
              {creative.weak.map((w) => <Chip key={w.angle} tone="weak">{w.angle}</Chip>)}
            </div>
          </div>
        )}

        {(config?.typical_daily_budget_cents || config?.typical_duration_days) && (
          <p className="text-[12px] text-slate">
            Typically run: {[config.typical_daily_budget_cents ? `${money(config.typical_daily_budget_cents)}/day` : null, config.typical_duration_days ? `${config.typical_duration_days}-day flights` : null].filter(Boolean).join(", ")}.
          </p>
        )}
      </div>
    </Disclosure>
  );
}
