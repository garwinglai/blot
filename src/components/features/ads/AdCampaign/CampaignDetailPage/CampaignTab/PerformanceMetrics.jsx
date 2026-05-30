"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { useBrandKit, useCampaignBenchmarks } from "@/hooks";
import { formatCurrency, formatNumber } from "../shared";
import { buildFunnel, buildBenchmarks } from "./performanceLogic";

export default function PerformanceMetrics({ campaign }) {
  const { business } = useBrandKit();
  const insights = campaign.insights || {};
  const industry = business?.industry || null;

  // Three-layer cascade: platform_benchmarks (Blot users) > sourced industry ×
  // objective (WS25/TW25/LEB26/ADA26) > pooled industry > cross-industry.
  // The API resolves and returns the playbook-shape benchmark + source meta.
  const { benchmarks: bench, meta: benchMeta } = useCampaignBenchmarks(campaign.id, {
    objective: campaign.objective,
    dailyBudgetCents: campaign.dailyBudget || null,
  });

  const funnel = buildFunnel(campaign, insights);
  const benchmarks = buildBenchmarks(campaign, insights, bench);

  return (
    <section>
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-ink">Key metrics</h2>
        <MetricsTooltip />
      </div>

      <div className="rounded-xl border border-slate/10 bg-paper px-5 py-5 space-y-5">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 md:gap-8">
          <Funnel stages={funnel} />
          <Benchmarks
            bars={benchmarks}
            industryName={business?.industry}
            objectiveName={campaign.objective}
            industrySet={Boolean(industry)}
            available={benchmarks.length > 0}
            sourceMeta={benchMeta}
          />
        </div>
      </div>
    </section>
  );
}

function Funnel({ stages }) {
  if (!stages.length) return null;
  // Bars sized as % of the first non-zero stage so drop-off reads at a glance.
  const reachAnchor = stages.find((s) => s.count > 0)?.count || 1;

  return (
    <div>
      <h3 className="text-[11px] uppercase tracking-wide text-slate/70 mb-3">Funnel</h3>
      <ol className="space-y-3">
        {stages.map((s) => {
          const widthPct = Math.max(4, ((s.count || 0) / reachAnchor) * 100);
          return (
            <li key={s.label}>
              <div className="flex items-baseline justify-between gap-3 mb-1">
                <span className="text-sm text-ink">{s.label}</span>
                <span className="flex items-baseline gap-2">
                  {s.rateLabel && (
                    <span className="text-slate/60 text-xs">({s.rateLabel})</span>
                  )}
                  <span className="text-sm tabular-nums text-ink">{s.display}</span>
                </span>
              </div>
              <div className="h-1.5 bg-slate/8 rounded-full overflow-hidden">
                <div className={`h-full rounded-full ${s.tone || "bg-plum/40"}`} style={{ width: `${widthPct}%` }} />
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function Benchmarks({ bars, industryName, objectiveName, industrySet, available, sourceMeta }) {
  if (!available) {
    const message = !industrySet
      ? "Set your industry in Brand Kit so Blot can show how this campaign compares."
      : `No published ${objectiveName?.toLowerCase() || ""} benchmark for ${industryName} in our 2025–2026 sources yet. We won't estimate.`;
    return (
      <div>
        <h3 className="text-[11px] uppercase tracking-wide text-slate/70 mb-3">Vs industry</h3>
        <p className="text-sm text-slate leading-relaxed">{message}</p>
      </div>
    );
  }

  const headerSuffix = industryName ? ` · ${industryName}` : "";

  return (
    <div>
      <h3 className="text-[11px] uppercase tracking-wide text-slate/70 mb-3">
        Vs industry{headerSuffix}
      </h3>
      <div className="space-y-3">
        {bars.map((b) => <BenchmarkBar key={b.label} {...b} />)}
      </div>
      <SourceFootnote meta={sourceMeta} />
    </div>
  );
}

const SOURCE_LABELS = {
  blot_platform: "Blot platform data",
  blot_platform_relaxed: "Blot platform data",
  industry_objective: "Industry benchmark",
  industry_external: "Industry benchmark",
  industry_cross_industry: "Cross-industry estimate",
};

function SourceFootnote({ meta }) {
  if (!meta?.source) return null;
  const label = SOURCE_LABELS[meta.source];
  if (!label) return null;

  const isPlatform = meta.source.startsWith("blot_platform");
  const detail = isPlatform && meta.campaignCount ? ` · ${meta.campaignCount} campaigns` : "";

  return (
    <p className="text-[10px] text-slate/50 mt-3">
      {label}{detail}
    </p>
  );
}

const TONE_TEXT = {
  good: "text-emerald-600",
  typical: "text-slate/70",
  watch: "text-amber-600",
  concern: "text-apricot",
};

function BenchmarkBar({ label, actualDisplay, benchmarkDisplay, tone, ratioLabel }) {
  const ratioColor = TONE_TEXT[tone] || TONE_TEXT.typical;
  return (
    <div className="flex items-baseline justify-between gap-3">
      <div className="min-w-0">
        <p className="text-sm text-ink">{label}</p>
        {ratioLabel && (
          <p className={`text-[11px] ${ratioColor}`}>{ratioLabel}</p>
        )}
      </div>
      <div className="text-right shrink-0">
        <p className="text-sm tabular-nums text-ink">{actualDisplay}</p>
        <p className="text-[11px] text-slate/60">vs {benchmarkDisplay}</p>
      </div>
    </div>
  );
}

function MetricsTooltip() {
  return (
    <div className="group relative">
      <InformationCircleIcon className="w-4 h-4 text-slate/40 hover:text-slate/60" />
      <div className="absolute right-0 top-full mt-2 z-20 hidden group-hover:block">
        <div className="bg-coal text-cream text-xs p-3 rounded-lg shadow-lg w-72">
          <p className="font-medium mb-2">How to read this</p>
          <p className="text-cream/80 leading-relaxed">
            Left: funnel volume — bar length shows drop-off stage to stage. Right: each rate vs your industry median. Emerald = ahead, amber/apricot = behind.
          </p>
        </div>
      </div>
    </div>
  );
}
