"use client";

import FactRow from "./FactRow";
import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";
import { sectionId } from "./factKinds";
import { LockToggle } from "../../../brand/LockToggle";

/**
 * One section of Business Context. Always shown, even empty, because its Add button is the way
 * in: an empty section is the place a missing fact goes, not something to hide. Adding opens a
 * drawer (FactDrawer) with room for examples, rather than a bare field in every section.
 */
export default function FactGroup({ group, facts, lock, onOpen, onRemove }) {
  const sectionLocked = Boolean(lock?.isSectionLocked(group.kind));
  return (
    <section id={sectionId(group.kind)} data-title={group.title} className="scroll-mt-4 space-y-2.5">
      <div>
        <div className="flex items-center gap-1">
          <h3 className="text-sm font-semibold text-ink">{group.title}</h3>
          {lock && <LockToggle locked={sectionLocked} label={group.title} onToggle={() => lock.toggleSection(group.kind)} />}
          <Button variant="plum-soft" size="xs" icon={PlusIcon} onClick={() => onOpen({ group })} className="ml-auto" aria-label={`Add to ${group.title}`}>
            Add
          </Button>
        </div>
        <p className="text-xs text-slate mt-0.5">{group.hint}</p>
      </div>
      {facts.length > 0 && (
        <ul className="space-y-2">
          {facts.map((f) => (
            <FactRow
              key={f.id}
              fact={f}
              quote={group.quote}
              lock={lock && { locked: lock.isRowLocked(f), held: sectionLocked, onToggle: () => lock.toggleRow(f.id) }}
              onOpen={() => onOpen({ group, fact: f })}
              onRemove={onRemove}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
