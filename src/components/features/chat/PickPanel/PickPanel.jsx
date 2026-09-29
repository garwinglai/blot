"use client";

import { useId, useState } from "react";
import { ArrowRightIcon } from "@heroicons/react/20/solid";
import PickHeader from "./PickHeader";
import PickBody from "./PickBody";
import { orderedIds, pickReply } from "./latestPick";

const plural = (n) => `${n} ad${n === 1 ? "" : "s"}`;

/**
 * The composer, turned into a checklist for the question Blot just asked.
 *
 * Blot's own picks arrive checked, so agreeing is one tap. Picking past what the budget
 * reads is allowed and says what it costs, never blocked (feedback_no_hard_blocks).
 * "Type something else" hands the owner their normal composer back, for an angle of their
 * own or a question. Remounted per message (keyed by the caller), so a new menu starts
 * open, from Blot's picks.
 *
 * ⚠️ A THEMED CARD, NOT THE COMPOSER'S COAL. Owner call 2026-09-29: it has to read as light
 * in light mode, so it sits on `card` and every colour on it flips (see PickRow).
 */
export default function PickPanel({ pick, onSend, onTypeInstead, busy = false }) {
  const listId = useId();
  const [open, setOpen] = useState(true);
  const [chosen, setChosen] = useState(() => new Set(pick.picked));
  const toggle = (id) => setChosen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const ids = orderedIds(pick.groups).filter((id) => chosen.has(id));
  const over = Boolean(pick.max && ids.length > pick.max);

  return (
    <div className="relative flex flex-col border border-silver bg-card shadow-sm" style={{ borderRadius: "12px 12px 12px 0" }}>
      <PickHeader count={ids.length} max={pick.max} over={over} open={open} onToggle={() => setOpen((v) => !v)} listId={listId} />
      <PickBody id={listId} open={open} groups={pick.groups} chosen={chosen} onToggle={toggle} over={over} />
      <div className="flex items-center justify-between gap-3 border-t border-hairline px-4 py-2.5">
        <button type="button" onClick={onTypeInstead} className="text-[13px] text-slate transition-colors hover:text-ink">
          Type something else
        </button>
        <button
          type="button"
          disabled={!ids.length || busy}
          onClick={() => onSend(pickReply(pick.verb, ids))}
          className="flex items-center gap-2 rounded-lg bg-plum px-3.5 py-1.5 text-[13px] font-semibold text-on-plum transition-opacity hover:opacity-90 disabled:cursor-default disabled:opacity-40"
        >
          {ids.length ? `Run ${plural(ids.length)}` : "Pick at least one"}
          <ArrowRightIcon aria-hidden="true" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
