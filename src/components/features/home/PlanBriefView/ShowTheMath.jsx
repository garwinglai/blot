"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "motion/react";
import { ChevronRightIcon } from "@heroicons/react/24/outline";

const SOURCE_LABELS = {
  past_campaigns: "Based on your past campaign data",
  blend: "Blended: your data + industry averages",
  industry_benchmark: "Based on industry averages",
  blot_platform: "Based on similar campaigns on Blot",
  blot_platform_relaxed: "Based on similar campaigns on Blot (broader match)",
  industry_external: "Based on industry averages",
  industry_cross_industry: "Based on cross-industry averages",
};

const CONFIDENCE_STYLES = {
  high: "bg-emerald-500",
  moderate: "bg-amber-500",
  low: "bg-slate/40",
};

export default function ShowTheMath({ data, dashboard }) {
  const [open, setOpen] = useState(false);
  const predictions = data?.predictions;
  const metricsSource = data?.metrics_source;
  const benchmarkSource = data?.benchmark_source;
  const benchmarkConfidence = data?.benchmark_confidence;
  const pastWeight = data?.metrics_past_weight;

  const hasContent = predictions || metricsSource || benchmarkSource;
  if (!hasContent) return null;

  return (
    <div>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex items-center gap-2 w-full text-left py-2 group"
      >
        <ChevronRightIcon
          className={`w-4 h-4 text-slate transition-transform duration-200 ${open ? "rotate-90" : ""}`}
        />
        <span className="text-sm uppercase tracking-wider text-slate/60 group-hover:text-slate transition-colors">
          Show the Math
        </span>
      </button>

      <AnimatePresence initial={false}>
        {open && (
          <motion.div
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={{ height: 0, opacity: 0 }}
            transition={{ duration: 0.2, ease: "easeInOut" }}
            className="overflow-hidden"
          >
            <div className="space-y-5 pt-2 pb-1">
              {/* Data source badge */}
              <SourceBadge
                metricsSource={metricsSource}
                benchmarkSource={benchmarkSource}
                benchmarkConfidence={benchmarkConfidence}
                pastWeight={pastWeight}
                industry={dashboard?.industry}
              />

              {/* Break-even formula */}
              {dashboard?.targetRoas && dashboard?.marginPercent && (
                <FormulaBlock
                  title="Break-even math"
                  steps={[
                    `Your margin: ${dashboard.marginPercent}%`,
                    `Break-even ROAS = 100 / ${dashboard.marginPercent} = ${dashboard.targetRoas.toFixed(1)}x`,
                    ...(dashboard.targetCpaCents && dashboard.aovCents ? [
                      `Product price: $${Math.round(dashboard.aovCents / 100)}`,
                      `Break-even CPA = $${Math.round(dashboard.aovCents / 100)} x ${dashboard.marginPercent}% = $${Math.round(dashboard.targetCpaCents / 100)}`,
                    ] : []),
                  ]}
                  conclusion={`You need $${dashboard.targetRoas.toFixed(1)} back for every $1 in ad spend to break even.`}
                />
              )}

              {/* Projection chain */}
              {predictions && (
                <FormulaBlock
                  title="Projection chain"
                  steps={[
                    predictions.projectedImpressions ? `Impressions: ${predictions.projectedImpressions.toLocaleString()}` : null,
                    predictions.projectedClicks ? `Clicks: ${predictions.projectedClicks.toLocaleString()}` : null,
                    predictions.projectedConversions != null ? `Conversions: ${predictions.projectedConversions}` : null,
                    predictions.projectedRevenueCents ? `Revenue: $${Math.round(predictions.projectedRevenueCents / 100)}` : null,
                    predictions.projectedRoas != null ? `ROAS: ${predictions.projectedRoas.toFixed(1)}x` : null,
                  ].filter(Boolean)}
                />
              )}

              {/* Blot vs Meta responsibility */}
              <ResponsibilitySplit data={data} />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function SourceBadge({ metricsSource, benchmarkSource, benchmarkConfidence, pastWeight, industry }) {
  const source = benchmarkSource || metricsSource;
  if (!source) return null;

  let label = SOURCE_LABELS[source] || `Source: ${source}`;
  if (source === "blend" && pastWeight != null) {
    const pct = Math.round(pastWeight * 100);
    label = `Blended: ${pct}% your data, ${100 - pct}% ${industry || "industry"} averages`;
  }

  const confidenceStyle = CONFIDENCE_STYLES[benchmarkConfidence] || CONFIDENCE_STYLES.moderate;

  return (
    <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate/5">
      <div className={`w-1.5 h-1.5 rounded-full ${confidenceStyle} shrink-0`} />
      <p className="text-[12px] text-ink/60">{label}</p>
    </div>
  );
}

function FormulaBlock({ title, steps, conclusion }) {
  return (
    <div>
      <p className="text-[13px] font-medium text-ink mb-1">{title}</p>
      <div className="bg-slate/5 rounded-lg px-3 py-2 space-y-0.5">
        {steps.map((step, i) => (
          <p key={i} className="text-[12px] font-mono text-ink/70">{step}</p>
        ))}
      </div>
      {conclusion && (
        <p className="text-[13px] text-ink/60 mt-1.5 leading-relaxed">{conclusion}</p>
      )}
    </div>
  );
}

const OBJECTIVE_LABELS = {
  SALES: "Sales",
  LEADS: "Leads",
  TRAFFIC: "Traffic",
  AWARENESS: "Awareness",
  ENGAGEMENT: "Engagement",
};

function ResponsibilitySplit({ data }) {
  const pd = data || {};
  const adSetCount = pd.ad_sets?.length || 1;
  const objective = pd.objective || "SALES";
  const geo = pd.audience?.geo;
  const geoLabel = geo?.states?.length ? geo.states.join(", ") : "United States";

  return (
    <div>
      <p className="text-[13px] font-medium text-ink mb-2">Who decides what</p>
      <div className="grid grid-cols-2 gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-plum uppercase tracking-wider">Blot decides</p>
          <ul className="space-y-1 text-[12px] text-ink/60 leading-relaxed">
            <li>Objective: {OBJECTIVE_LABELS[objective] || objective}</li>
            <li>Budget and duration</li>
            <li>Target location: {geoLabel}</li>
            <li>{adSetCount} ad set{adSetCount > 1 ? "s" : ""}</li>
            <li>When to kill, scale, or refresh</li>
          </ul>
        </div>
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-slate uppercase tracking-wider">Meta decides</p>
          <ul className="space-y-1 text-[12px] text-ink/60 leading-relaxed">
            <li>Who sees your ads</li>
            <li>When to show them</li>
            <li>Where (Feed, Stories, Reels)</li>
            <li>How much to bid</li>
            <li>Which creative gets shown more</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
