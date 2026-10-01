"use client";

import { useState } from "react";
import { useBusinessFacts } from "@/hooks";
import { SkeletonRows } from "@/components/ui";
import { isFactKindLocked, isFactLocked } from "@/lib/brand/lockedFields";
import { FACT_GROUPS } from "./factKinds";
import FactGroup from "./FactGroup";
import KnowsNav from "./KnowsNav";
import FactDrawer from "./FactDrawer";
import ReadingNote from "./ReadingNote";

/**
 * Brand Kit → Business Context: true things about the business, each from their site or from them.
 *
 * ⚠️ MATERIAL, NOT COPY. The ad step builds ideas from these and is told never to quote them, so
 * this is a list to correct, not a form to fill in (owner call 2026-10-01).
 *
 * Locks ride the brand kit's own (branding.locked_fields): a section's lock keeps every fact in
 * it through a re-analyze, a row's lock keeps that one.
 */
export default function KnowsTab({ brandKit }) {
  const { facts, status, hasSite, loading, startRead, addFact, editFact, removeFact } = useBusinessFacts();
  const [drawer, setDrawer] = useState(null);
  if (loading) return <SkeletonRows rows={5} thumb={false} label="Loading business context" />;

  const byKind = Object.fromEntries(FACT_GROUPS.map((g) => [g.kind, facts.filter((f) => f.kind === g.kind)]));
  const counts = Object.fromEntries(FACT_GROUPS.map((g) => [g.kind, byKind[g.kind].length]));
  const locks = brandKit?.lockedFields;
  const lock = typeof brandKit?.toggleFactLock === "function" ? {
    isSectionLocked: (kind) => isFactKindLocked(locks, kind),
    isRowLocked: (fact) => isFactLocked(locks, fact),
    toggleSection: brandKit.toggleFactKindLock,
    toggleRow: brandKit.toggleFactLock,
  } : null;

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate">What Blot builds your ads from. Fix anything that is wrong, remove anything that is not true.</p>
      <ReadingNote status={status} hasSite={hasSite} count={facts.length} onRetry={startRead} />
      <div className="flex flex-col gap-4 @min-[600px]:flex-row @min-[600px]:gap-5">
        <KnowsNav counts={counts} />
        <div className="flex-1 min-w-0 space-y-7">
          {FACT_GROUPS.map((g) => (
            <FactGroup key={g.kind} group={g} facts={byKind[g.kind]} lock={lock} onOpen={setDrawer} onRemove={removeFact} />
          ))}
        </div>
      </div>
      <FactDrawer open={drawer} onAdd={addFact} onEdit={editFact} onClose={() => setDrawer(null)} />
    </div>
  );
}
