"use client";

import { useEffect, useRef, useState } from "react";
import { getAdAndAngleCounts } from "@/lib/ads/draft/getAdAndAngleCounts";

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
    function onClick(e) { if (wrapRef.current && !wrapRef.current.contains(e.target)) setOpen(false); }
    function onKey(e) { if (e.key === "Escape") setOpen(false); }
    window.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <span ref={wrapRef} className="relative inline-block">
      <button type="button" onClick={() => setOpen((v) => !v)} className="text-plum/85 underline decoration-plum/30 underline-offset-2 hover:decoration-plum/70 transition-colors">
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

function ordinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

// Trim Blot's role suffix ("— 1% Lookalike", "— Past Customers") off
// the audience name so we surface just the user's list name.
function audienceSourceName(audience) {
  if (!audience?.name) return null;
  return audience.name.split("—")[0].trim() || null;
}

function describeAdSet(adSet, vm) {
  const t = adSet?.targeting || {};
  const lookalike = (t.custom_audiences || []).find((a) => a.role === "lookalike_1pct");
  const excludesPastCustomers = (t.excluded_custom_audiences || []).some((a) => a.role === "past_customers");

  if (adSet.role === "prospecting") {
    if (lookalike) {
      const src = audienceSourceName(lookalike);
      const tail = excludesPastCustomers ? ", excluding existing customers" : "";
      return src
        ? <>finding new buyers similar to your <span className="font-medium text-ink">{src}</span> list{tail}</>
        : <>finding new buyers similar to your past customers{tail}</>;
    }
    return <>testing 1 audience, letting Meta find your best buyers via <HighlightedTerm term="broad targeting">broad targeting</HighlightedTerm></>;
  }

  if (adSet.role === "retention") {
    const pastCustomers = (t.custom_audiences || []).find((a) => a.role === "past_customers");
    const src = audienceSourceName(pastCustomers);
    const cohortSize = vm.cohort?.size;
    if (src) {
      const sizeLabel = cohortSize ? `your ${cohortSize.toLocaleString()} customers` : "customers";
      return <><HighlightedTerm term="re-target">re-targeting</HighlightedTerm> {sizeLabel} from your <span className="font-medium text-ink">{src}</span> list</>;
    }
    return <><HighlightedTerm term="re-target">re-targeting</HighlightedTerm>{cohortSize ? ` your ${cohortSize.toLocaleString()} past customers` : " your past customers"}</>;
  }
  return adSet.name;
}

// Card-less Campaign structure list. Reads vm.adSets (the v4 fragment is
// carried additively on v5 plans too, so this works for both shapes).
// describeAdSet pulls custom_audiences / excluded_custom_audiences off the
// per-ad-set targeting block so the user's picked list (lookalike source,
// past-customer cohort) surfaces inline instead of being hidden behind a
// generic role label.
export default function AudienceGroups({ vm }) {
  if (!vm) return null;
  const adSets = vm.adSets || [];
  if (adSets.length === 0) return null;

  // Read both counts from the engine's source of truth (test_structure
  // for v5, creative_capacity for v4) so this surface stays in sync with
  // CreativeTab and Blot's system prompt. Falls back to the legacy
  // formula only when neither field exists on the plan.
  const planDataShim = {
    test_structure: vm.testStructure || null,
    ad_sets: adSets,
    creative_capacity: vm.creativeCapacity || null,
  };
  const { adCount: totalAdsFromHelper, angleCount: anglesFromHelper } =
    getAdAndAngleCounts(planDataShim);
  const totalAds =
    totalAdsFromHelper || adSets.reduce((sum, a) => sum + (a.ads_per_ad_set || 0), 0);
  const angles =
    anglesFromHelper || Math.max(3, Math.min(8, Math.round((totalAds || 1) / 4) || totalAds || 5));

  const items = [
    { lead: "1 campaign", body: "one campaign is best per product" },
    ...adSets.map((adSet, i) => ({ lead: `${ordinal(i + 1)} ad set`, body: describeAdSet(adSet, vm) })),
    { lead: `${totalAds} ads`, body: `based on your budget, we can support testing ${angles} angles with ${totalAds} ads` },
  ];

  return (
    <div>
      <h3 className="text-[15px] font-semibold text-ink mb-2">Campaign structure</h3>
      <ul className="space-y-1.5">
        {items.map((it, i) => (
          <li key={i} className="text-[13px] leading-relaxed text-ink/85 flex items-start gap-2.5">
            <span className="w-1 h-1 rounded-full bg-slate/40 mt-2 shrink-0" aria-hidden="true" />
            <span>
              <span className="font-medium text-ink">{it.lead}</span>
              <span className="text-slate/50"> - </span>
              <span>{it.body}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
