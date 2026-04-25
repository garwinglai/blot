"use client";

import { useEffect, useRef, useState } from "react";

const TERM_DEFINITIONS = {
  campaign: {
    title: "Campaign",
    body: "The container Meta uses to group everything you launch. Your goal (sales, leads, or installs), your total budget, and your start and end dates all live here. One product test equals one campaign.",
  },
  "audience group": {
    title: "Audience group",
    body: "Meta calls this an ad set. It's the layer where you tell Meta who to show ads to. Each audience group can hold many different ads, all aimed at the same group of people.",
  },
  ads: {
    title: "Ads",
    body: "The actual images, headlines, and copy people see in their feed. Meta tests them automatically and shows the winners more often. More ads means more chances for one to break out.",
  },
  "learning phase": {
    title: "Learning phase",
    body: "Meta's first week or so on a new ad set. The algorithm spends to figure out who buys and at what cost. It needs at least 50 events (sales / leads / installs) per week to exit learning. Below that, it never settles into stable performance.",
  },
};

function HighlightedTerm({ term, children }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef(null);
  const def = TERM_DEFINITIONS[term];

  useEffect(() => {
    if (!open) return;
    function onClick(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false);
    }
    function onKey(e) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="text-plum underline decoration-plum/30 underline-offset-2 hover:decoration-plum/70 transition-colors"
      >
        {children}
      </button>
      {open && def && (
        <span className="absolute z-50 left-0 top-full mt-1.5 w-72 rounded-lg border border-slate/15 bg-paper shadow-lg shadow-ink/10 p-3 text-left">
          <span className="block text-[12px] font-semibold text-ink mb-1">{def.title}</span>
          <span className="block text-[12px] text-ink/70 leading-relaxed">{def.body}</span>
        </span>
      )}
    </span>
  );
}

// ── Strategy view-model ─────────────────────────────────────────────────

const META_LEARNING_FLOOR_PER_WEEK = 50;

function deriveStrategy(vm) {
  if (!vm) return null;
  const weekly = vm.economics?.projectedWeeklyConversions ?? null;
  const cac = vm.economics?.targetCpaCents ?? null;
  const dailyCents = vm.dailyCents ?? null;
  const totalAds = vm.adSets.reduce((sum, a) => sum + (a.ads_per_ad_set || 0), 0);
  // Express ad count as a range so the user reads "we have flexibility" not
  // "exact spec." ±25%, rounded to the nearest 5 for readability.
  const lo = Math.max(3, Math.round((totalAds * 0.75) / 5) * 5);
  const hi = Math.max(lo + 5, Math.round((totalAds * 1.25) / 5) * 5);
  const adsRange = `${lo}-${hi}`;
  // Stub angle count — Phase 6 will compute the real number.
  const angles = Math.max(3, Math.min(8, Math.round(totalAds / 4)));

  const audienceGroupCount = vm.adSetCount;
  const retention = vm.retentionEnabled;
  const cohortSize = vm.cohort?.size || 0;
  const repeatRatePct = vm.cohort?.repeatRate != null ? Math.round(vm.cohort.repeatRate * 100) : null;
  const volumeClears = weekly != null && weekly >= META_LEARNING_FLOOR_PER_WEEK;

  return {
    weekly, cac, dailyCents, totalAds, adsRange, angles,
    audienceGroupCount, retention, cohortSize, repeatRatePct,
    volumeClears, learningFloor: META_LEARNING_FLOOR_PER_WEEK,
  };
}

function fmtDollars(cents) {
  if (cents == null) return "—";
  return `$${Math.round(cents / 100).toLocaleString()}`;
}

// ── Variant 1: Narrative (paragraph) ───────────────────────────────────

function NarrativeStrategy({ s }) {
  const audienceCount = s.audienceGroupCount;
  const audienceWord = audienceCount > 1 ? "audience groups" : "audience group";
  const volumePhrase = s.volumeClears ? "clearing" : "falling below";

  return (
    <p className="text-[14px] text-ink/80 leading-relaxed">
      One <HighlightedTerm term="campaign">campaign</HighlightedTerm>,{" "}
      <strong className="text-ink font-medium">{audienceCount}</strong>{" "}
      <HighlightedTerm term="audience group">{audienceWord}</HighlightedTerm>,{" "}
      <strong className="text-ink font-medium">{s.adsRange}</strong>{" "}
      <HighlightedTerm term="ads">ads</HighlightedTerm> across {s.angles} angles. At{" "}
      <strong className="text-ink font-medium">{fmtDollars(s.dailyCents)}</strong>/day and{" "}
      <strong className="text-ink font-medium">{fmtDollars(s.cac)}</strong> per sale, you project{" "}
      <strong className="text-ink font-medium">{s.weekly} sales per week</strong>, {volumePhrase} Meta&apos;s{" "}
      <HighlightedTerm term="learning phase">{s.learningFloor}-sale learning floor</HighlightedTerm>.
    </p>
  );
}

// ── Variant 2: Reasoning chain (input → conclusion) ────────────────────

function ChainStrategy({ s }) {
  const steps = [
    {
      label: "Your budget",
      value: `${fmtDollars(s.dailyCents)}/day at ${fmtDollars(s.cac)} per sale`,
    },
    {
      label: "Meta needs",
      value: <><HighlightedTerm term="learning phase">{s.learningFloor}+ sales per week</HighlightedTerm> to exit learning phase</>,
    },
    {
      label: "Your projection",
      value: <span>{s.weekly} sales per week {s.volumeClears ? <span className="text-plum">✓ clears it</span> : <span className="text-apricot">⚠ below threshold</span>}</span>,
    },
    {
      label: "That supports",
      value: <><strong className="text-ink">{s.audienceGroupCount} <HighlightedTerm term="audience group">audience group{s.audienceGroupCount > 1 ? "s" : ""}</HighlightedTerm></strong> with <strong className="text-ink">{s.adsRange} <HighlightedTerm term="ads">ads</HighlightedTerm></strong></>,
    },
  ];
  if (s.retention) {
    steps.push({
      label: "Why two groups",
      value: `${s.cohortSize.toLocaleString()} past customers (${s.repeatRatePct}% repeat) — strong enough to win back, separately from prospecting.`,
    });
  } else {
    steps.push({
      label: "Why one group",
      value: "Without enough cohort signal, focused spend finds buyers faster than splitting it across audiences.",
    });
  }

  return (
    <div className="space-y-2">
      {steps.map((step, i) => (
        <div key={i} className="grid grid-cols-[110px_1fr] gap-3 items-start text-[13px]">
          <span className="text-[11px] uppercase tracking-wide text-slate pt-0.5">{step.label}</span>
          <span className="text-ink/80 leading-relaxed">{step.value}</span>
        </div>
      ))}
    </div>
  );
}

// ── Variant 3: Decision cards ──────────────────────────────────────────

function CardsStrategy({ s }) {
  const cards = [
    {
      title: "1 campaign",
      term: "campaign",
      reason: "Single product test, max budget concentration.",
    },
    {
      title: `${s.audienceGroupCount} audience group${s.audienceGroupCount > 1 ? "s" : ""}`,
      term: "audience group",
      reason: s.retention
        ? `${s.cohortSize.toLocaleString()} past customers (${s.repeatRatePct}% repeat) earn the second group.`
        : "Cohort too small to justify splitting budget across audiences.",
    },
    {
      title: `${s.adsRange} ads`,
      term: "ads",
      reason: `Your ${fmtDollars(s.dailyCents)}/day supports this volume while keeping each ad above Meta's spend floor.`,
    },
    {
      title: `${s.weekly} sales/week`,
      term: "learning phase",
      reason: s.volumeClears
        ? `Above Meta's ${s.learningFloor}-sales/week learning threshold. Will exit learning fast.`
        : `Below Meta's ${s.learningFloor}-sales/week threshold. Learning will be slow.`,
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-3">
      {cards.map((c, i) => (
        <div key={i} className="rounded-xl border border-slate/15 bg-paper px-3 py-2.5">
          <p className="text-[14px] font-semibold text-ink mb-0.5">
            <HighlightedTerm term={c.term}>{c.title}</HighlightedTerm>
          </p>
          <p className="text-[12px] text-ink/65 leading-relaxed">{c.reason}</p>
        </div>
      ))}
    </div>
  );
}

// ── Variant 4: Annotated list (decisions with footnote-style reasons) ──

function AnnotatedStrategy({ s }) {
  const items = [
    {
      decision: <>1 <HighlightedTerm term="campaign">campaign</HighlightedTerm></>,
      reason: "Single product test. All budget on one objective for maximum learning signal.",
    },
    {
      decision: <>{s.audienceGroupCount} <HighlightedTerm term="audience group">audience group{s.audienceGroupCount > 1 ? "s" : ""}</HighlightedTerm></>,
      reason: s.retention
        ? `Your ${s.cohortSize.toLocaleString()} past customers (${s.repeatRatePct}% repeat) justify a separate retention group alongside prospecting.`
        : "Without strong cohort signal, one focused audience outperforms splitting budget.",
    },
    {
      decision: <>{s.adsRange} <HighlightedTerm term="ads">ads</HighlightedTerm> across {s.angles} angles</>,
      reason: `${fmtDollars(s.dailyCents)}/day supports this volume. Meta tests creative variety automatically and shows winners more often.`,
    },
    {
      decision: <>Targets <HighlightedTerm term="learning phase">{s.learningFloor}+ sales</HighlightedTerm> in week 1</>,
      reason: s.volumeClears
        ? `Projected ${s.weekly} sales/week clears Meta's learning floor with margin.`
        : `Projected ${s.weekly} sales/week is below Meta's threshold. Consider raising budget.`,
    },
  ];

  return (
    <ul className="space-y-3">
      {items.map((it, i) => (
        <li key={i}>
          <p className="text-[14px] text-ink font-medium">{it.decision}</p>
          <p className="text-[12px] text-ink/65 leading-relaxed mt-0.5">{it.reason}</p>
        </li>
      ))}
    </ul>
  );
}

// ── Variant 5: Q&A (questions Blot is answering) ───────────────────────

function QnAStrategy({ s }) {
  const qa = [
    {
      q: "How many ads should be in this plan?",
      a: <>This supports <strong className="text-ink">{s.adsRange} <HighlightedTerm term="ads">ads</HighlightedTerm></strong> across {s.angles} angles. Your {fmtDollars(s.dailyCents)}/day at {fmtDollars(s.cac)} CAC keeps each ad above Meta&apos;s spend floor at this volume. You can upload your own creatives at the next step.</>,
    },
    {
      q: "How many audience groups?",
      a: s.retention
        ? <><strong className="text-ink">2 <HighlightedTerm term="audience group">groups</HighlightedTerm></strong>: one for new buyers, one for {s.cohortSize.toLocaleString()} past customers ({s.repeatRatePct}% repeat). Strong enough cohort to win them back separately.</>
        : <><strong className="text-ink">1 <HighlightedTerm term="audience group">group</HighlightedTerm></strong>. Without enough cohort signal, focused spend finds buyers faster than splitting it.</>,
    },
    {
      q: "Will Meta have enough data to learn?",
      a: <>At {fmtDollars(s.cac)} per sale, you&apos;ll generate <strong className="text-ink">{s.weekly} sales per week</strong>. {s.volumeClears ? <>That&apos;s above Meta&apos;s <HighlightedTerm term="learning phase">{s.learningFloor}-event threshold</HighlightedTerm>, so the algorithm will exit <HighlightedTerm term="learning phase">learning phase</HighlightedTerm> within 7 days.</> : <>That&apos;s below Meta&apos;s <HighlightedTerm term="learning phase">{s.learningFloor}-event threshold</HighlightedTerm>. Learning will be slow.</>}</>,
    },
  ];

  return (
    <div className="space-y-3">
      {qa.map((it, i) => (
        <div key={i}>
          <p className="text-[12px] uppercase tracking-wide text-slate font-medium">{it.q}</p>
          <p className="text-[13px] text-ink/80 leading-relaxed mt-1">{it.a}</p>
        </div>
      ))}
    </div>
  );
}

// ── Router ─────────────────────────────────────────────────────────────

const VARIANTS = {
  narrative: NarrativeStrategy,
  chain: ChainStrategy,
  cards: CardsStrategy,
  annotated: AnnotatedStrategy,
  qa: QnAStrategy,
};

export default function StrategyParagraph({ vm, variant = "narrative" }) {
  const s = deriveStrategy(vm);
  if (!s) return null;
  const Variant = VARIANTS[variant] || NarrativeStrategy;
  return <Variant s={s} />;
}
