"use client";

import { useState } from "react";
import { seedCreatives } from "@/lib/ads/cohortDraft/cohortDraftShape";

/**
 * Empty state shown when no draft exists yet for this plan. Offers to
 * seed the editor with N cold + M retargeting blank creatives based on
 * seedGroups passed by the parent (derived from plan_data.audience.ad_sets).
 *
 * Once seeded, the parent's useCohortDraft picks up the new row and
 * renders the editor.
 */
export default function CohortEditorEmptyState({ planId, seedGroups, onSeed }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);

  const groups = Array.isArray(seedGroups) && seedGroups.length > 0
    ? seedGroups
    : [{ role: "cold", count: 3 }];

  const totalCount = groups.reduce((s, g) => s + (g.count || 0), 0);

  async function handleSeed() {
    if (!planId) return;
    setBusy(true);
    setErr(null);
    try {
      const creatives = seedCreatives(groups);
      await onSeed(creatives, {});
    } catch (e) {
      setErr(e?.message || "Failed to seed draft");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-col items-center justify-center p-10 max-w-md mx-auto text-center">
      <div className="w-12 h-12 rounded-full bg-plum/10 flex items-center justify-center text-plum mb-3">
        <svg className="w-6 h-6" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <path d="M9 9h6M9 13h6M9 17h3" />
        </svg>
      </div>
      <h3 className="text-[15px] font-semibold text-ink mb-1">No creative draft yet</h3>
      <p className="text-[13px] text-slate/70 leading-snug mb-4">
        Seed the editor with {totalCount} blank ad slot{totalCount === 1 ? "" : "s"} based on your plan's audience structure ({groups.map((g) => `${g.count} ${g.role}`).join(" · ")}). You can fill them in via chat or here directly.
      </p>
      <button
        type="button"
        onClick={handleSeed}
        disabled={busy}
        className="text-[13px] bg-plum text-white px-4 py-2 rounded-md hover:bg-plum/90 disabled:opacity-60"
      >
        {busy ? "Seeding…" : `Seed ${totalCount} ad slot${totalCount === 1 ? "" : "s"}`}
      </button>
      {err && <p className="text-[12px] text-apricot mt-2">{err}</p>}
    </div>
  );
}
