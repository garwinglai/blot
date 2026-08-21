"use client";

import { useEffect, useState } from "react";
import PlanFieldModal from "../PlanFieldModal";
import RadioCard from "./RadioCard";
import { useMetaPages } from "@/hooks/meta/useMetaPages";

/**
 * Campaign identity — which Facebook Page the ads post as. The linked Instagram
 * account follows the Page automatically, so this one choice sets both. Blot's
 * default is the account's connected Page; pick another if you run more than one.
 */
export default function IdentityEditor({ isOpen, planData, onClose, onSave }) {
  const { pages, connectedPageId, isLoading } = useMetaPages();
  const pinnedId = planData?.identity?.page_id || null;
  const effectiveId = pinnedId || connectedPageId || null;

  const [selectedId, setSelectedId] = useState(effectiveId);
  useEffect(() => {
    if (isOpen) setSelectedId(pinnedId || connectedPageId || null);
      // Seeded on the OPEN transition only. Reacting to the value as well would
    // re-seed mid-edit when the previous save's revalidation lands, throwing
    // the owner's pick away — see hooks/ui/useSeedOnOpen.
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  const selected = pages.find((p) => p.id === selectedId) || null;
  const changed = (selectedId || null) !== (pinnedId || null);

  return (
    <PlanFieldModal
      isOpen={isOpen}
      onClose={onClose}
      title="Identity"
      description="The Facebook Page your ads post as. Your ads also run from the Instagram account linked to this Page."
      onSave={() => onSave({ pageId: selectedId, pageName: selected?.name || null })}
      canSave={changed && !!selectedId}
    >
      {isLoading && <p className="text-[13px] text-slate/60">Loading your Pages…</p>}
      {!isLoading && pages.length === 0 && (
        <p className="text-[13px] text-slate/60">No advertisable Pages found on this account.</p>
      )}
      {!isLoading &&
        pages.map((p) => (
          <RadioCard
            key={p.id}
            selected={selectedId === p.id}
            onSelect={() => setSelectedId(p.id)}
            title={p.name}
            description={p.id === connectedPageId ? "Your connected Page (Blot's default)" : undefined}
          />
        ))}
    </PlanFieldModal>
  );
}

// Row summary: the pinned Page name, else the account default, else a neutral
// label while the list loads.
export function formatIdentity(planData, connectedPageName) {
  return planData?.identity?.page_name || connectedPageName || "Your connected Page";
}
