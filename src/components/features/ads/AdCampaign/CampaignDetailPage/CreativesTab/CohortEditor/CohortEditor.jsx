"use client";

import { useState, useEffect } from "react";
import { useCohortDraft } from "@/hooks/cohort/useCohortDraft";
import AdNavColumn from "./AdNavColumn";
import TodolistColumn from "./TodolistColumn";
import PlacementPreviewColumn from "./PlacementPreviewColumn";
import CohortEditorEmptyState from "./CohortEditorEmptyState";

/**
 * 3-column creative editor (Phase 5C).
 *
 * Layout:
 *   ┌────────────┬────────────────────────┬───────────────────┐
 *   │ AdNavColumn│ TodolistColumn          │ PlacementPreview │
 *   │ (left)     │ (center, 5 rows per ad) │ (right, 3 tabs)   │
 *   └────────────┴────────────────────────┴───────────────────┘
 *
 * Mobile (<1280px): asset preview stacks on top, then nav, then todolist.
 *
 * Source of truth: creative_cohort_drafts row, accessed via useCohortDraft.
 * The editor doesn't directly write to generated_ads — that bridge happens
 * at Launch Review (Phase 6) when the user commits the draft.
 */
export default function CohortEditor({
  planId,
  brand = {},
  products = [],
  intent = {},
  seedGroups = null,   // [{ role, count }] passed by parent (from plan_data)
  className = "",
}) {
  const {
    draft,
    isLoading,
    error,
    counts,
    refresh,
    saveDraft,
    updateRow,
    isLocked,
  } = useCohortDraft(planId);

  // Track active ad index for the center+right columns.
  const [activeIndex, setActiveIndex] = useState(0);

  // When the draft loads or new creatives appear, clamp activeIndex into range.
  useEffect(() => {
    const total = (draft?.creatives || []).length;
    if (total > 0 && activeIndex >= total) {
      setActiveIndex(0);
    }
  }, [draft?.creatives, activeIndex]);

  if (isLoading) {
    return <p className="text-[13px] text-slate/60 p-6">Loading creative editor…</p>;
  }
  if (error) {
    return (
      <div className="p-6">
        <p className="text-[13px] text-apricot">Failed to load editor: {error.message}</p>
        <button type="button" onClick={refresh} className="text-[12px] text-plum hover:underline mt-2">
          Try again
        </button>
      </div>
    );
  }
  if (!draft) {
    return (
      <CohortEditorEmptyState
        planId={planId}
        seedGroups={seedGroups}
        onSeed={saveDraft}
      />
    );
  }

  const creatives = draft.creatives || [];
  const activeCreative = creatives[activeIndex] || null;

  return (
    <div className={`grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)_320px] gap-0 h-full min-h-0 ${className}`}>
      <AdNavColumn
        creatives={creatives}
        activeIndex={activeIndex}
        onSelect={setActiveIndex}
        counts={counts}
      />
      <TodolistColumn
        creative={activeCreative}
        adIndex={activeCreative?.ad_index}
        isLocked={isLocked}
        onRowUpdate={updateRow}
        onRowLockToggle={(adIdx, rowKey) =>
          updateRow(adIdx, rowKey, _readCurrentRowValue(activeCreative, rowKey), {
            lock: !isLocked(adIdx, rowKey),
          })
        }
      />
      <PlacementPreviewColumn
        creative={activeCreative}
        brand={brand}
        products={products}
        intent={intent}
      />
    </div>
  );
}

/**
 * Mirror of the hook's internal helper. Inlined here because the lock-toggle
 * UI path doesn't need to round-trip through the hook.
 */
function _readCurrentRowValue(creative, rowKey) {
  if (!creative) return null;
  switch (rowKey) {
    case "angle":  return creative.angle || null;
    case "hook":   return creative.hook || null;
    case "asset":  return creative.asset_id || null;
    case "cta":    return creative.cta || null;
    case "copy":   return creative.copy || null;
    default:       return null;
  }
}
