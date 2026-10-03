"use client";

import { PlusIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";
import FactRow from "./FactRow";
import { sectionId } from "./factKinds";
import { LockToggle } from "../../../brand/LockToggle";

/**
 * A Business Context section that holds rules rather than facts (Off-limits, Words to avoid).
 * Looks and works like FactGroup: Add opens the drawer, a row opens it to edit, the cross
 * removes it. `rows` are { key, text, detail? }, keyed by their text, which the drawers keep
 * unique. `lock` is LockToggle props for the whole list, or null when it has none.
 */
export default function RuleGroup({ group, rows, lock = null, onOpen, onRemove }) {
  return (
    <section id={sectionId(group.kind)} data-title={group.title} className="scroll-mt-4 space-y-2.5">
      <div>
        <div className="flex items-center gap-1">
          <h3 className="text-sm font-semibold text-ink">{group.title}</h3>
          {lock && <LockToggle {...lock} />}
          <Button variant="plum-soft" size="xs" icon={PlusIcon} onClick={() => onOpen({})} className="ml-auto" aria-label={`Add to ${group.title}`}>
            Add
          </Button>
        </div>
        <p className="text-xs text-slate mt-0.5">{group.hint}</p>
      </div>
      {rows.length > 0 && (
        <ul className="space-y-2">
          {rows.map((row) => (
            <FactRow
              key={row.key}
              fact={{ id: row.key, text: row.text, detail: row.detail || null }}
              onOpen={() => onOpen({ item: row.item })}
              onRemove={onRemove}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
