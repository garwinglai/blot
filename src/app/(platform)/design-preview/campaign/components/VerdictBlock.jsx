"use client";

import { tierTone, fmtCurrency } from "./format";

export default function VerdictBlock({ campaign, variant = "paragraph" }) {
  if (!campaign.verdict) return null;
  if (variant === "glance") return <Glance campaign={campaign} />;
  if (variant === "headline") return <Headline campaign={campaign} />;
  if (variant === "equation") return <Equation campaign={campaign} />;
  return <Paragraph campaign={campaign} />;
}

function Paragraph({ campaign }) {
  const tone = tierTone(campaign.verdict.tier);
  return (
    <div className="space-y-3">
      <p className="text-[15px] leading-relaxed text-ink">
        <span className={`inline-block w-2 h-2 rounded-full ${tone.dot} mr-2 align-middle`} />
        {campaign.verdict.summary}
      </p>
      <p className="text-[15px] leading-relaxed text-slate">
        <span className="text-ink font-medium">Next:</span> {campaign.verdict.nextStep}
      </p>
      {campaign.targets?.estimated && (
        <p className="text-xs text-slate/70 italic">
          Target estimated from industry benchmark — <button className="underline hover:text-ink">confirm your target</button> for a sharper verdict.
        </p>
      )}
    </div>
  );
}

function Glance({ campaign }) {
  const tone = tierTone(campaign.verdict.tier);
  return (
    <div className="flex items-center gap-3">
      <span className={`inline-flex items-center gap-1.5 text-sm font-medium ${tone.text}`}>
        <span className={`w-2 h-2 rounded-full ${tone.dot}`} />
        {tone.label}
      </span>
      <span className="text-slate/40">·</span>
      <span className="text-sm text-slate">
        {fmtCurrency(campaign.spentCents)} spent · {campaign.insights.leads ?? campaign.insights.purchases ?? 0} results · next step ready
      </span>
    </div>
  );
}

function Headline({ campaign }) {
  const tone = tierTone(campaign.verdict.tier);
  const headline = campaign.verdict.summary.split(".")[0] + ".";
  return (
    <div className="space-y-2">
      <h2 className="text-2xl font-semibold text-ink leading-tight">
        <span className={`inline-block w-2.5 h-2.5 rounded-full ${tone.dot} mr-2.5 align-middle`} />
        {headline}
      </h2>
      <p className="text-sm text-slate leading-relaxed">{campaign.verdict.nextStep}</p>
    </div>
  );
}

function Equation({ campaign }) {
  const tone = tierTone(campaign.verdict.tier);
  const m = campaign.insights;
  const target = campaign.targets?.cplCents || campaign.targets?.cpaCents;
  const actual = m.cplCents || m.cpaCents;
  return (
    <div className="space-y-3">
      <div className="flex items-baseline gap-3 font-mono">
        <span className="text-2xl font-semibold text-ink tabular-nums">{fmtCurrency(actual)}</span>
        <span className="text-slate">vs</span>
        <span className="text-2xl text-slate tabular-nums">{target ? fmtCurrency(target) : "—"}</span>
        <span className={`text-sm font-medium ml-2 ${tone.text}`}>{tone.label}</span>
      </div>
      <p className="text-sm text-slate leading-relaxed">{campaign.verdict.nextStep}</p>
    </div>
  );
}
