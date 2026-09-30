"use client";

import { useEffect, useId, useState } from "react";
import PickHeader from "./PickHeader";
import PickBody from "./PickBody";
import PickIdeas from "./PickIdeas";
import PickFooter from "./PickFooter";
import { orderedIds, pickReply, buildPickReply } from "./latestPick";

/**
 * The composer, turned into a checklist for the question Blot just asked.
 *
 * Blot's own picks arrive checked, so agreeing is one tap. Picking past what the budget
 * reads is allowed and says what it costs, never blocked (feedback_no_hard_blocks).
 * Esc (or its button, bottom left) closes it and hands the owner their composer back. The
 * step stays open, so asking Blot for the angles again puts the picker back up.
 *
 * ⚠️ "GENERATE MORE" NEVER CLOSES IT. Owner call 2026-09-29: PickComposer holds this panel
 * up while the turn runs (`loadingMore`) and hands it the grown menu under the same key, so
 * the checks and ideas stay. `initial` still carries them if it does remount.
 *
 * ⚠️ A THEMED CARD, NOT THE COMPOSER'S COAL. Owner call 2026-09-29: it has to read as light
 * in light mode, so it sits on `card` and every colour on it flips (see PickRow).
 */
export default function PickPanel({ pick, onSend, onMore = null, onTypeInstead, busy = false, loadingMore = false, initial = null, onChange = null }) {
  const listId = useId();
  const all = orderedIds(pick.groups);
  const [open, setOpen] = useState(true);
  const [chosen, setChosen] = useState(() => new Set(initial ? initial.chosen.filter((id) => all.includes(id)) : pick.picked));
  const [ideas, setIdeas] = useState(() => initial?.ideas || []);
  useEffect(() => { onChange?.({ chosen: [...chosen], ideas }); }, [chosen, ideas, onChange]);
  // Esc closes the picker and hands the composer back (owner call 2026-09-29).
  useEffect(() => {
    const onKey = (e) => { if (e.key === "Escape" && !e.defaultPrevented && !loadingMore) onTypeInstead?.(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onTypeInstead, loadingMore]);

  const toggle = (id) => setChosen((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });
  const toggleIdea = (key) => setIdeas((prev) => prev.map((i) => (i.key === key ? { ...i, checked: !i.checked } : i)));
  const ids = all.filter((id) => chosen.has(id));
  const kept = ideas.filter((i) => i.checked).map((i) => i.text);
  const count = ids.length + kept.length;
  const over = Boolean(pick.max && count > pick.max);
  const reply = (verb, picturesLine = null) => (pick.ideas
    ? buildPickReply({ verb, ids, ideas: kept, picturesLine })
    : pickReply(verb, ids));

  return (
    <div className="relative flex flex-col border border-silver bg-card shadow-sm" style={{ borderRadius: "12px 12px 12px 0" }}>
      <PickHeader
        title={pick.title}
        count={count}
        max={pick.max}
        over={over}
        open={open}
        onToggle={() => setOpen((v) => !v)}
        listId={listId}
        more={pick.more}
        onMore={pick.more ? onMore || (() => onSend(pick.more)) : null}
        busy={busy}
        loading={loadingMore}
      />
      <PickBody id={listId} open={open} groups={pick.groups} chosen={chosen} onToggle={toggle} ideas={ideas} onToggleIdea={toggleIdea} over={over} />
      {open && pick.ideas && (
        <PickIdeas disabled={loadingMore} onAdd={(text) => setIdeas((prev) => [...prev, { key: `idea-${prev.length + 1}-${text.length}`, text, checked: true }])} />
      )}
      <PickFooter
        count={count}
        verb={pick.verb}
        pictures={pick.pictures}
        busy={busy || loadingMore}
        onRun={() => onSend(reply(pick.verb))}
        onPictures={() => onSend(reply(pick.pictures.verb, pick.pictures.line))}
        onClose={loadingMore ? null : onTypeInstead}
      />
    </div>
  );
}
