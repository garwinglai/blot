"use client";

import FactRow from "./FactRow";
import AddFact from "./AddFact";
import { sectionId } from "./factKinds";
import { LockToggle } from "../../../brand/LockToggle";

/**
 * One section of Business Context. Always shown, even empty, because its add field is the way
 * in: an empty section is the place a missing fact goes, not something to hide.
 */
export default function FactGroup({ group, facts, lock, onAdd, onEdit, onRemove }) {
  const sectionLocked = Boolean(lock?.isSectionLocked(group.kind));
  return (
    <section id={sectionId(group.kind)} data-title={group.title} className="scroll-mt-4 space-y-2.5">
      <div>
        <div className="flex items-center gap-1.5">
          {lock && <LockToggle locked={sectionLocked} label={group.title} onToggle={() => lock.toggleSection(group.kind)} className="-ml-1.5" />}
          <h3 className="text-sm font-semibold text-ink">{group.title}</h3>
          {facts.length > 0 && <span className="ml-auto text-xs text-slate tabular-nums">{facts.length}</span>}
        </div>
        <p className="text-xs text-slate mt-0.5">{group.hint}</p>
        {group.example && <p className="text-xs text-slate mt-1 italic">For example: {group.example}</p>}
      </div>
      {facts.length > 0 && (
        <ul className="space-y-2">
          {facts.map((f) => (
            <FactRow
              key={f.id}
              fact={f}
              quote={group.quote}
              lock={lock && { locked: lock.isRowLocked(f), held: sectionLocked, onToggle: () => lock.toggleRow(f.id) }}
              onEdit={onEdit}
              onRemove={onRemove}
            />
          ))}
        </ul>
      )}
      <AddFact kind={group.kind} title={group.title} placeholder={group.placeholder} onAdd={onAdd} />
    </section>
  );
}
