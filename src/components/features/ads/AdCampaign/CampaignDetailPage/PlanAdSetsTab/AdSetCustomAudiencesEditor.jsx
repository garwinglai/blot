"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import { flattenCustomAudienceOptions } from "@/lib/ads/plan/customAudienceOptions";

/**
 * Per-ad-set custom audiences. Each of the user's saved customer lists exposes
 * real Meta audiences (the list itself, its lookalike). Each audience is
 * 3-state for THIS ad set: Off, Target (include), or Exclude. Target and Exclude
 * stay disjoint because a single toggle can't be both — Meta rejects an id in
 * both lists. Save hands back { include, exclude } as arrays of audience IDs.
 */
export default function AdSetCustomAudiencesEditor({ isOpen, adSet, onClose, onSave }) {
  const { lists, loading } = useCustomerLists(isOpen);
  const options = useMemo(() => flattenCustomAudienceOptions(lists), [lists]);

  const t = adSet?.targeting || {};
  const initial = useMemo(() => {
    const state = {};
    for (const a of t.custom_audiences || []) if (a?.id || a) state[String(a.id || a)] = "target";
    for (const a of t.excluded_custom_audiences || []) if (a?.id || a) state[String(a.id || a)] = "exclude";
    return state;
  }, [t.custom_audiences, t.excluded_custom_audiences]);

  const [choice, setChoice] = useSeedOnOpen(isOpen, initial);

  const include = Object.keys(choice).filter((id) => choice[id] === "target");
  const exclude = Object.keys(choice).filter((id) => choice[id] === "exclude");
  const changed = JSON.stringify(choice) !== JSON.stringify(initial);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Custom audiences"
      description="Target or exclude your saved customer lists on this ad set. Target a lookalike to prospect, or exclude past customers so cold budget isn't wasted on buyers."
      onSave={() => onSave({ include, exclude })}
      canSave={changed}
    >
      {loading && options.length === 0 ? (
        <p className="text-[13px] text-slate">Loading your audiences…</p>
      ) : options.length === 0 ? (
        <p className="text-[13px] text-slate">
          No audiences yet. Upload a customer list in Brand Kit → Customers to target or exclude it here.
        </p>
      ) : (
        <div className="space-y-2">
          {options.map((opt) => (
            <div key={opt.id} className="flex items-center justify-between gap-3">
              <span className="text-[13px] text-ink truncate">{opt.label}</span>
              <div className="inline-flex rounded-md border border-slate/25 p-0.5 gap-0.5 shrink-0">
                {[["off", "Off"], ["target", "Target"], ["exclude", "Exclude"]].map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setChoice((c) => ({ ...c, [opt.id]: val }))}
                    className={`text-[12px] px-2.5 py-1 rounded transition-colors ${
                      (choice[opt.id] || "off") === val ? "bg-plum text-on-plum" : "text-slate hover:text-ink"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </PlanFieldModal>
  );
}
