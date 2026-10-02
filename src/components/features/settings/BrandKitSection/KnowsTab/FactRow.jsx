"use client";

import { XMarkIcon } from "@heroicons/react/24/outline";
import { IconButton } from "@/components/ui";
import { LockToggle } from "../../../brand/LockToggle";

/**
 * One fact. Clicking the words opens it in the edit drawer (FactDrawer), where there is room for
 * examples and "Improve with AI"; the cross removes it for good. A quote kind keeps its marks,
 * since those are someone's exact words.
 *
 * `fact.detail` is an optional second line, like an Off-limits rule's reason.
 *
 * The lock sits first in the row. While its whole section is locked (`held`) it shows locked and
 * cannot be turned off from here, since the section's lock is the one keeping it.
 */
export default function FactRow({ fact, quote = false, lock = null, onOpen, onRemove }) {
  return (
    <li className={`group flex items-start gap-1 rounded-md border border-silver/60 bg-paper ${lock ? "pl-1" : "pl-3"} pr-1 py-1 transition-colors hover:border-plum/50`}>
      {lock && (
        <LockToggle
          locked={lock.locked || lock.held}
          disabled={lock.held}
          label={fact.text.length > 40 ? `${fact.text.slice(0, 40)}...` : fact.text}
          onToggle={lock.onToggle}
          className="shrink-0"
        />
      )}
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Edit ${fact.text}`}
        className="flex-1 min-w-0 py-1 text-left text-sm leading-relaxed text-ink"
      >
        {quote ? `"${fact.text}"` : fact.text}
        {fact.detail && <span className="block text-xs text-slate">{fact.detail}</span>}
      </button>
      <IconButton
        icon={XMarkIcon}
        label="Remove"
        variant="ghost"
        size="xs"
        onClick={() => onRemove(fact.id)}
        className="shrink-0 opacity-50 group-hover:opacity-100 focus-visible:opacity-100"
      />
    </li>
  );
}
