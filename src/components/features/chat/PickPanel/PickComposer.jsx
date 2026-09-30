"use client";

import { useCallback, useEffect, useState } from "react";
import PickPanel from "./PickPanel";
import { latestPick } from "./latestPick";

/**
 * The owner's checks and ideas carry into the next picker only when it is the same menu
 * grown ("Generate more" keeps every concept, word for word, and adds some). A different menu,
 * even one reusing the same ids, starts from Blot's picks.
 */
const itemKeys = (pick) => pick.groups.flatMap((g) => g.items.map((i) => `${i.id}\u0000${i.text}`));
const continues = (carry, keys) => Boolean(carry) && carry.forKeys.length > 0 && carry.forKeys.every((k) => keys.includes(k));

/**
 * The composer slot: the picker while Blot's last message is waiting on a pick, the normal
 * composer (`children`) otherwise.
 *
 * ⚠️ NEVER A TRAP. Esc puts the composer back for that message, with a way back to the
 * picker above it, so an owner who wants their own angle or has a question is never made to
 * tick a box first. Nothing shows while a turn is running or the composer is locked.
 *
 * ⚠️ EXCEPT "GENERATE MORE" (owner call 2026-09-29): the picker stays up through that turn,
 * its button loading and the rest disabled, and the grown menu lands in the SAME panel (same
 * key, so checks, ideas and scroll stay), which then scrolls down to the new rows.
 */
export default function PickComposer({ messages, busy = false, locked = false, onSend, children }) {
  const [typingFor, setTypingFor] = useState(null);
  const [carry, setCarry] = useState(null);
  const [held, setHeld] = useState(null);
  const [keyFor, setKeyFor] = useState({});
  const live = busy || locked ? null : latestPick(messages);
  const loadingMore = Boolean(held && busy && !locked);
  const pick = live || (loadingMore ? held.pick : null);
  // The grown menu takes over the held panel's key; a turn that brought none lets it go.
  useEffect(() => {
    if (!held || busy) return;
    if (live && live.messageId !== held.pick.messageId) setKeyFor((m) => ({ ...m, [live.messageId]: held.key }));
    setHeld(null);
  }, [held, busy, live]);
  const keys = pick ? itemKeys(pick) : [];
  const keysKey = keys.join("\u0001");
  const remember = useCallback((state) => setCarry({ ...state, forKeys: keysKey.split("\u0001").filter(Boolean) }), [keysKey]);

  if (!pick) return children;
  const panelKey = keyFor[pick.messageId] || (held && live && live.messageId !== held.pick.messageId ? held.key : pick.messageId);
  if (typingFor === pick.messageId && !loadingMore) {
    return (
      <>
        <button
          type="button"
          onClick={() => setTypingFor(null)}
          className="mb-1.5 px-1 text-[12px] font-medium text-plum hover:text-plum/80 transition-colors"
        >
          Back to the picks
        </button>
        {children}
      </>
    );
  }
  return (
    <PickPanel
      key={panelKey}
      pick={pick}
      onSend={onSend}
      onMore={() => { setHeld({ pick, key: panelKey }); onSend(pick.more); }}
      onTypeInstead={() => setTypingFor(pick.messageId)}
      busy={busy}
      loadingMore={loadingMore}
      initial={continues(carry, keys) ? carry : null}
      onChange={remember}
    />
  );
}
