"use client";

import { useEffect, useRef, useState } from "react";
import AudienceAdSetCard from "./v5/AudienceAdSetCard";

const TERM_DEFINITIONS = {
  "re-target": {
    title: "Re-targeting",
    body: "Showing ads to people who already know your brand. They've bought, browsed, or signed up before. Higher conversion rate, lower cost per sale.",
  },
  "broad targeting": {
    title: "Broad targeting",
    body: "Letting Meta pick the audience based on your goal, instead of you specifying interests or demographics. Meta uses signals from past buyers and your pixel to find similar people.",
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
        className="text-plum/85 underline decoration-plum/30 underline-offset-2 hover:decoration-plum/70 transition-colors"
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

function describeAudience(adSet, vm) {
  const isProspecting = adSet.role === "prospecting";
  const isRetention = adSet.role === "retention";
  if (isProspecting) {
    return (
      <>
        Let Meta find your best buyers using <HighlightedTerm term="broad targeting">broad targeting</HighlightedTerm>.
      </>
    );
  }
  if (isRetention) {
    const cohortSize = vm.cohort?.size;
    return (
      <>
        <HighlightedTerm term="re-target">Re-target</HighlightedTerm> your{cohortSize ? ` ${cohortSize.toLocaleString()}` : ""} past customers.
      </>
    );
  }
  return adSet.name;
}

// v5 path (`v5AdSets` prop carries dashboard.v5.audienceAdSets): renders
// each ad set via AudienceAdSetCard (role + budget split + targeting +
// optimization event). Per-ad-set funnel band differences surface in the
// FunnelChart drill-in, not here. v4 path unchanged when v5AdSets absent.
export default function AudienceGroups({ vm, v5AdSets }) {
  if (Array.isArray(v5AdSets) && v5AdSets.length > 0) {
    return (
      <div className="rounded-xl border border-slate/15 bg-paper px-4 py-3">
        <p className="text-[10px] uppercase tracking-wide text-slate mb-2.5">Audiences</p>
        <div className="space-y-2">
          {v5AdSets.map((adSet, i) => (
            <AudienceAdSetCard key={adSet.ad_set_id_local || i} adSet={adSet} index={i} />
          ))}
        </div>
      </div>
    );
  }

  if (!vm) return null;
  const adSets = vm.adSets || [];
  if (adSets.length === 0) return null;

  return (
    <div className="rounded-xl border border-slate/15 bg-paper px-4 py-3">
      <p className="text-[10px] uppercase tracking-wide text-slate mb-2.5">Audiences</p>
      <div className="space-y-2.5">
        {adSets.map((adSet, i) => (
          <div key={i}>
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-[13px] font-medium text-ink">Set {i + 1}</p>
              <p className="text-[11px] text-slate tabular-nums">{adSet.budget_split_pct}% budget</p>
            </div>
            <p className="text-[12px] text-ink/65 mt-0.5 leading-relaxed">{describeAudience(adSet, vm)}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
