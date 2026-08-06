"use client";

import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";

const CARD_W = 260;
const CARD_H = 130; // approximate, for the viewport clamp only

// "In beta" pill under the rail logo. The message is too long for the shared
// Tooltip (a 220px dark chip), so this uses a card-styled popover that opens to
// the right of the narrow rail, portalled + fixed so it clears the rail's stack.
export default function BetaBadge() {
  const pillRef = useRef(null);
  const [coords, setCoords] = useState(null);

  const show = useCallback(() => {
    const el = pillRef.current;
    if (!el || typeof window === "undefined") return;
    const r = el.getBoundingClientRect();
    // Top-anchored, not centered: the pill sits near the top of the rail, so a
    // centered card would hang off the top edge. Growing downward from the
    // pill's top keeps it onscreen at any viewport height. Then clamp both ways
    // in case the rail is ever scrolled or the window is very short.
    const y = Math.min(Math.max(r.top - 2, 8), window.innerHeight - CARD_H - 8);
    setCoords({ x: r.right + 12, y });
  }, []);
  const hide = useCallback(() => setCoords(null), []);

  return (
    <span
      ref={pillRef}
      tabIndex={0}
      role="note"
      aria-label="Blot is in beta"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      className="shrink-0 self-center cursor-default rounded-full border border-plum/30 bg-plum/10 px-1.5 py-[1px] text-[9px] font-medium uppercase tracking-[0.06em] text-plum outline-none transition-colors hover:bg-plum/15 focus-visible:ring-2 focus-visible:ring-plum/40"
    >
      In beta
      {coords && typeof document !== "undefined" &&
        createPortal(
          <span
            role="tooltip"
            style={{ position: "fixed", left: coords.x, top: coords.y, width: CARD_W }}
            className="pointer-events-none z-[100] block rounded-lg border border-silver/40 bg-card p-3 text-left shadow-lg"
          >
            {/* Arrow, tucked against the pill and level with it. Offsets are
                inline so the negative value can't be dropped by the class
                pipeline and land the square on top of the copy. */}
            <span
              style={{ left: -5, top: 8 }}
              className="absolute h-2 w-2 rotate-45 border-b border-l border-silver/40 bg-card"
            />
            <span className="block text-xs font-semibold text-ink">We&rsquo;re in beta</span>
            <span className="mt-1 block text-xs leading-relaxed text-slate">
              Found a bug or want a feature? Chat with us using the chat icon at the bottom
              left. We add new features based on priority and what most people ask for.
            </span>
          </span>,
          document.body,
        )}
    </span>
  );
}
