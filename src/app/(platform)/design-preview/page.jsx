"use client";

import { Suspense, useCallback } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { buildV4ViewModel } from "@/hooks/plan";
import { FIXTURES, FIXTURE_LABELS, dtcRetention } from "./fixtures";
import LayoutTight from "./components/LayoutTight";
import LayoutConfident from "./components/LayoutConfident";
import LayoutWildcard from "./components/LayoutWildcard";
import WizardFooter from "./components/WizardFooter";

const LAYOUTS = { tight: LayoutTight, confident: LayoutConfident, wildcard: LayoutWildcard };
const LAYOUT_LABELS = { tight: "Tight (one screen)", confident: "Confident (proof)", wildcard: "Wildcard (hero)" };
const FUNNEL_LABELS = {
  table: "Table (projected vs actuals)",
  "big-numbers": "Big numbers (4-card grid)",
  hero: "Hero (CPA + profit anchor)",
  stepped: "Stepped flow",
};
const TIMELINE_LABELS = { labeled: "Labeled", banded: "Banded phases" };
// Five verdict styles, ordered shortest → longest. Direct is the default
// because the user wants this surface to read at a glance, with detail
// available via the toolbar swap.
const VERDICT_LABELS = {
  "glance": "Glance (badge + numbers)",
  "headline": "Headline only",
  "equation": "Equation",
  "direct": "Direct (verdict + 1 action)",
  "action-led": "Action-led (full)",
};
const TIER_LABELS = { auto: "Auto (from fixture)", strong: "Strong (green)", tight: "Tight (amber)", weak: "Weak (red)" };

// Verdict-tier override values. Targets gross-per-sale around $25 (the value
// dtcRetention's $45 AOV × 55% margin produces) so the override demonstrates
// each verdict tier without changing the fixture itself. CAC drives the
// verdict; LTV is left untouched in strong/tight, lowered in weak so the
// "CAC > LTV" branch fires cleanly. Overrides the funnel only when needed
// for the verdict story, not the projections.
const TIER_OVERRIDES = {
  strong: { target_cpa_cents: 800 }, // gross $25 - CAC $8 = $17 profit, healthy
  tight: { target_cpa_cents: 2200 }, // gross $25 - CAC $22 = $3 profit, thin
  weak: { target_cpa_cents: 6000 }, // gross $25 - CAC $60 = -$35 loss, LTV doesn't save it
};

function applyTierOverride(planData, tier) {
  if (tier === "auto" || !TIER_OVERRIDES[tier]) return planData;
  return {
    ...planData,
    economics: {
      ...planData.economics,
      ...TIER_OVERRIDES[tier],
    },
  };
}

const COHORT_LABELS = {
  auto: "Auto (from fixture)",
  enabled: "With cohort (LTV + retention)",
  disabled: "Without cohort (no LTV)",
};

// Hero density variants (Tight layout only — the wildcard + confident layouts
// are visually distinct enough that they're not the right surface for these
// experiments). "Panels" is default: it's the simplification that drops the
// redundant plan-target row while keeping the stats grid for context.
const HERO_LABELS = {
  minimal: "Minimal (verdict only)",
  panels: "Panels (no plan-target row)",
  "plan-target": "Plan target only",
  full: "Full (panels + plan target)",
};

const STRATEGY_LABELS = {
  narrative: "Narrative (paragraph)",
  chain: "Reasoning chain",
  cards: "Decision cards",
  annotated: "Annotated list",
  qa: "Q&A",
};

// Preview-only toggle that shows how the timeline fills as the cron loop
// completes checkpoints. Pristine = launch-day reality. Mid-flight = a few
// done, one current, rest future. Complete = end-of-campaign retrospective.
const PROGRESS_LABELS = {
  pristine: "Pristine (Day 0 only)",
  "mid-flight": "Mid-flight (some done)",
  complete: "Complete (all done)",
};

// Pulled from the dtcRetention fixture so we don't duplicate the shape.
const DEMO_COHORT = dtcRetention.plan_data.cohort;
const DEMO_RETENTION_AD_SET = dtcRetention.plan_data.ad_sets_v4.find((a) => a.role === "retention");

function applyCohortOverride(planData, mode) {
  if (mode === "auto") return planData;
  const adSets = planData.ad_sets_v4 || [];
  const prospecting = adSets.find((a) => a.role === "prospecting");
  const retention = adSets.find((a) => a.role === "retention");

  if (mode === "enabled") {
    return {
      ...planData,
      cohort: DEMO_COHORT,
      ad_sets_v4: retention
        ? adSets
        : [
            { ...prospecting, budget_split_pct: 75 },
            DEMO_RETENTION_AD_SET,
          ],
    };
  }
  if (mode === "disabled") {
    return {
      ...planData,
      cohort: {
        size: 0,
        repeat_rate: 0,
        avg_ltv_cents: null,
        product_repeat_rate: 0,
        product_aov_cents: null,
        product_repeat_interval_days: null,
        match_count: null,
        ad_set_count_decision: { count: 1, retention_eligible: false, reason: "no_cohort" },
      },
      ad_sets_v4: prospecting ? [{ ...prospecting, budget_split_pct: 100 }] : [],
    };
  }
  return planData;
}

function DesignPreviewInner() {
  const router = useRouter();
  const params = useSearchParams();

  const layout = params.get("layout") || "tight";
  const funnel = params.get("funnel") || "table";
  const timeline = params.get("timeline") || "labeled";
  const verdict = params.get("verdict") || "direct";
  const fixtureKey = params.get("fixture") || "dtcRetention";
  const tier = params.get("tier") || "auto";
  const cohort = params.get("cohort") || "auto";
  const hero = params.get("hero") || "panels";
  const strategy = params.get("strategy") || "narrative";
  const progress = params.get("progress") || "pristine";

  const fixture = FIXTURES[fixtureKey] || FIXTURES.dtcRetention;
  const planData = applyCohortOverride(applyTierOverride(fixture.plan_data, tier), cohort);
  const vm = buildV4ViewModel(planData);
  const Layout = LAYOUTS[layout] || LayoutTight;

  const setParam = useCallback((key, value) => {
    const next = new URLSearchParams(params.toString());
    next.set(key, value);
    router.replace(`?${next.toString()}`, { scroll: false });
  }, [params, router]);

  return (
    <div className="bg-paper min-h-full relative flex flex-col">
      <Toolbar
        layout={layout}
        funnel={funnel}
        timeline={timeline}
        verdict={verdict}
        fixtureKey={fixtureKey}
        tier={tier}
        cohort={cohort}
        hero={hero}
        strategy={strategy}
        progress={progress}
        onChange={setParam}
      />

      <div className="flex-1">
        <Layout
          vm={vm}
          planData={planData}
          brandKit={fixture.brandKit}
          funnelVariant={funnel}
          timelineVariant={timeline}
          verdictVariant={verdict}
          heroVariant={hero}
          strategyVariant={strategy}
          progress={progress}
        />
      </div>

      <WizardFooter currentStep="plan" />
    </div>
  );
}

function Toolbar({ layout, funnel, timeline, verdict, fixtureKey, tier, cohort, hero, strategy, progress, onChange }) {
  return (
    <div className="sticky top-0 z-40 border-b border-slate/15 bg-paper/95 backdrop-blur">
      <div className="max-w-5xl mx-auto px-6 py-2.5 flex flex-wrap items-center gap-x-4 gap-y-2">
        <span className="text-[11px] uppercase tracking-wide text-slate font-medium mr-2">/design-preview</span>
        <Selector label="Layout" value={layout} options={LAYOUT_LABELS} onChange={(v) => onChange("layout", v)} />
        <Selector label="Hero" value={hero} options={HERO_LABELS} onChange={(v) => onChange("hero", v)} />
        <Selector label="Verdict" value={verdict} options={VERDICT_LABELS} onChange={(v) => onChange("verdict", v)} />
        <Selector label="Strategy" value={strategy} options={STRATEGY_LABELS} onChange={(v) => onChange("strategy", v)} />
        <Selector label="Funnel" value={funnel} options={FUNNEL_LABELS} onChange={(v) => onChange("funnel", v)} />
        <Selector label="Timeline" value={timeline} options={TIMELINE_LABELS} onChange={(v) => onChange("timeline", v)} />
        <Selector label="Progress" value={progress} options={PROGRESS_LABELS} onChange={(v) => onChange("progress", v)} />
        <Selector label="Fixture" value={fixtureKey} options={FIXTURE_LABELS} onChange={(v) => onChange("fixture", v)} />
        <Selector label="Tier" value={tier} options={TIER_LABELS} onChange={(v) => onChange("tier", v)} />
        <Selector label="Cohort" value={cohort} options={COHORT_LABELS} onChange={(v) => onChange("cohort", v)} />
      </div>
    </div>
  );
}

function Selector({ label, value, options, onChange }) {
  return (
    <label className="flex items-center gap-1.5 text-[12px]">
      <span className="text-slate">{label}</span>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="bg-paper border border-slate/25 rounded px-2 py-1 text-ink text-[12px] focus:outline-none focus:border-plum/50"
      >
        {Object.entries(options).map(([k, v]) => (
          <option key={k} value={k}>{v}</option>
        ))}
      </select>
    </label>
  );
}

export default function DesignPreviewPage() {
  return (
    <Suspense fallback={<div className="p-6 text-slate text-[12px]">Loading…</div>}>
      <DesignPreviewInner />
    </Suspense>
  );
}
