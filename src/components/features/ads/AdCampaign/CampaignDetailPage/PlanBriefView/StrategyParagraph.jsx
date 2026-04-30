"use client";

import { useEffect, useRef, useState } from "react";
import BetLine from "./v5/BetLine";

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
  const angles = Math.max(3, Math.min(8, Math.round(totalAds / 4)));
  return {
    weekly,
    cac,
    dailyCents,
    adsRange,
    angles,
    audienceGroupCount: vm.adSetCount,
    volumeClears: weekly != null && weekly >= META_LEARNING_FLOOR_PER_WEEK,
    learningFloor: META_LEARNING_FLOOR_PER_WEEK,
  };
}

function fmtDollars(cents) {
  if (cents == null) return "—";
  return `$${Math.round(cents / 100).toLocaleString()}`;
}

// Narrative variant — single paragraph. WHAT clause leads, WHY clause
// follows. Numbers in font-medium for scan, popover terms in plum-link for
// "click to learn." Never both on the same word.
//
// v5 path: render hypothesis.bet above the narrative paragraph (cosmetic
// LLM-generated one-liner per master Section 16 call site #1). The
// underlying v4-shape narrative still renders because v5 plans carry the
// v4 fragment additively for backward compat.
export default function StrategyParagraph({ vm, bet }) {
  const s = deriveStrategy(vm);
  if (!s) return null;

  const audienceCount = s.audienceGroupCount;
  const audienceWord = audienceCount > 1 ? "audience groups" : "audience group";
  const volumePhrase = s.volumeClears ? "clearing" : "falling below";

  return (
    <div className="space-y-2.5">
      {bet && <BetLine bet={bet} />}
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
    </div>
  );
}
