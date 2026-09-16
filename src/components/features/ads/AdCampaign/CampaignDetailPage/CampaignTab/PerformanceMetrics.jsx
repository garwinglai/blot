"use client";

import { InformationCircleIcon } from "@heroicons/react/24/outline";
import { useBrandKit, useCampaignBenchmarks } from "@/hooks";
import { useMoney } from "@/contexts/CurrencyContext";
import { FlowBar } from "../shared";
import { buildBenchmarks } from "./performanceLogic";

export default function PerformanceMetrics({ campaign }) {
  const { business } = useBrandKit();
  const { currency } = useMoney();
  const insights = campaign.insights || {};
  const industry = business?.industry || null;

  // Three-layer cascade: platform_benchmarks (Blot users) > sourced industry ×
  // objective (WS25/TW25/LEB26/ADA26) > pooled industry > cross-industry.
  // The API resolves and returns the playbook-shape benchmark + source meta.
  const { benchmarks: bench, meta: benchMeta } = useCampaignBenchmarks(campaign.id, {
    objective: campaign.objective,
    dailyBudgetCents: campaign.dailyBudget || null,
  });

  const benchmarks = buildBenchmarks(campaign, insights, bench, currency);

  return (
    <section>
      <div className="flex items-center justify-between mb-2">
        <h2 className="text-sm font-semibold text-ink">Key metrics</h2>
        <MetricsTooltip />
      </div>

      <div className="rounded-xl border border-slate/10 bg-paper px-5 py-5 space-y-5">
        <div className="grid grid-cols-1 @min-[520px]:grid-cols-2 gap-6 @min-[520px]:gap-8">
          <div>
            <h3 className="text-[11px] uppercase tracking-wide text-slate mb-3">Funnel</h3>
            <FlowBar insights={insights} objective={campaign.objective} />
          </div>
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


function Benchmarks({ bars, industryName, objectiveName, industrySet, available, sourceMeta }) {
  if (!available) {
    const message = !industrySet
      ? "Set your industry in Brand Kit so Blot can show how this campaign compares."
      : `No published ${objectiveName?.toLowerCase() || ""} benchmark for ${industryName} in our 2025–2026 sources yet. We won't estimate.`;
    return (
      <div>
        <h3 className="text-[11px] uppercase tracking-wide text-slate mb-3">Vs industry</h3>
        <p className="text-sm text-slate leading-relaxed">{message}</p>
      </div>
    );
  }

  const headerSuffix = industryName ? ` · ${industryName}` : "";

  return (
    <div>
      <h3 className="text-[11px] uppercase tracking-wide text-slate mb-3">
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
    <p className="text-[11px] text-slate mt-3 leading-relaxed">
      {label}{detail}
    </p>
  );
}

const TONE_TEXT = {
  good: "text-sage-deep",
  typical: "text-slate",
  watch: "text-amber-deep",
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
        <p className="text-[11px] text-slate">vs {benchmarkDisplay}</p>
      </div>
    </div>
  );
}

function MetricsTooltip() {
  return (
    <div className="group relative">
      <InformationCircleIcon className="w-4 h-4 text-slate/40 hover:text-slate" />
      <div className="absolute right-0 top-full mt-2 z-20 hidden group-hover:block">
        <div className="bg-coal text-cream text-xs p-3 rounded-lg shadow-lg w-72">
          <p className="font-medium mb-2">How to read this</p>
          <p className="text-cream/80 leading-relaxed">
            Left: funnel volume. Bar length shows drop-off stage to stage. Right: your numbers vs the industry median. Emerald means ahead, amber and apricot mean behind.
          </p>
        </div>
      </div>
    </div>
  );
}
