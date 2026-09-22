"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSeedOnOpen } from "@/hooks/ui/useSeedOnOpen";
import { useCustomerLists } from "@/hooks/integrations/useCustomerLists";
import PlanFieldModal from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/PlanFieldModal";
import { flattenCustomAudienceOptions } from "@/lib/ads/plan/customAudienceOptions";

/**
 * Per-ad-set custom audiences. Each of the user's saved customer lists exposes
 * real Meta audiences (the list itself, its lookalike). Save hands back
 * { include, exclude } as arrays of audience IDs — always BOTH, whichever half is
 * being edited, because the transform rewrites the pair.
 *
 * ⚠️ `mode` SCOPES THE SCREEN TO ONE DECISION, BECAUSE THEY ARE TWO DECISIONS. Targeting a
 * list and excluding one behave differently on Meta — under Advantage+ a targeted list is a
 * hint it delivers past, while an exclusion is always obeyed — so the settings page gives
 * them a row each and each row opens this on its own half. The other half is still shown,
 * greyed, with the reason: an id cannot be in both lists (Meta rejects it), and an audience
 * that silently vanished from one screen because it was set on the other is how someone ends
 * up excluding the list they meant to target.
 */
export default function AdSetCustomAudiencesEditor({ isOpen, adSet, mode = "both", onClose, onSave }) {
  const scoped = mode === "target" || mode === "exclude";
  const other = mode === "target" ? "exclude" : "target";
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
      title={mode === "exclude" ? "Excluded audiences" : "Custom audiences"}
      description={mode === "exclude"
        ? "People who must never see this ad. Meta obeys an exclusion even under Advantage+, so this is where past customers go to stop cold budget being spent on people who already bought."
        : mode === "target"
          ? "Lists to show this ad to. Target a lookalike to prospect from people who resemble your buyers. Under Advantage+ this is a starting hint rather than a fence."
          : "Target or exclude your saved customer lists on this ad set. Target a lookalike to prospect, or exclude past customers so cold budget isn't wasted on buyers."}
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
          {options.map((opt) => {
            const state = choice[opt.id] || "off";
            // Set on the OTHER screen. Shown rather than hidden, and not clickable here:
            // Meta rejects an audience id that appears in both lists.
            const heldElsewhere = scoped && state === other;
            const states = scoped
              ? [["off", "Off"], [mode, mode === "target" ? "Target" : "Exclude"]]
              : [["off", "Off"], ["target", "Target"], ["exclude", "Exclude"]];
            return (
              <div key={opt.id} className="flex items-center justify-between gap-3">
                <span className={`truncate text-[13px] ${heldElsewhere ? "text-slate" : "text-ink"}`}>
                  {opt.label}
                  {heldElsewhere && (
                    <span className="ml-2 text-[11.5px] text-slate">
                      {other === "exclude" ? "excluded on this ad set" : "targeted on this ad set"}
                    </span>
                  )}
                </span>
                <div className="inline-flex shrink-0 gap-0.5 rounded-md border border-slate/25 p-0.5">
                  {states.map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      disabled={heldElsewhere}
                      onClick={() => setChoice((c) => ({ ...c, [opt.id]: val }))}
                      className={`rounded px-2.5 py-1 text-[12px] transition-colors ${
                        heldElsewhere ? "cursor-not-allowed text-slate/50"
                          : state === val ? "bg-plum text-on-plum" : "text-slate hover:text-ink"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </PlanFieldModal>
  );
}
