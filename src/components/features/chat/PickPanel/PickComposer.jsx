"use client";

import { useState } from "react";
import PickPanel from "./PickPanel";
import { latestPick } from "./latestPick";

/**
 * The composer slot: the picker while Blot's last message is waiting on a pick, the normal
 * composer (`children`) otherwise.
 *
 * ⚠️ NEVER A TRAP. "Type something else" puts the composer back for that message, with a
 * way back to the picker above it, so an owner who wants their own angle or has a question
 * is never made to tick a box first. Nothing shows while a turn is running or the composer
 * is locked.
 */
export default function PickComposer({ messages, busy = false, locked = false, onSend, children }) {
  const [typingFor, setTypingFor] = useState(null);
  const pick = busy || locked ? null : latestPick(messages);

  if (!pick) return children;
  if (typingFor === pick.messageId) {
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
  return <PickPanel key={pick.messageId} pick={pick} onSend={onSend} onTypeInstead={() => setTypingFor(pick.messageId)} busy={busy} />;
}
