"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "motion/react";
import ConfettiPiece from "./ConfettiPiece";
import { buildPieces, CONFETTI_MS } from "./confettiPieces";

const ONCE_KEY = "blot:welcomeConfetti";

/**
 * Blot marks raining down the first time someone lands on the welcome screen.
 * Plays once, then unmounts itself so nothing keeps ticking behind the page.
 *
 * The pieces are built in an effect rather than at render for two reasons:
 * they're randomized, so a server pass would hydrate into different positions,
 * and the session guard has to read sessionStorage, which only exists on the
 * client.
 *
 * Portaled to the body because both the welcome block and the idle view animate
 * transforms, and a transformed ancestor becomes the containing block for
 * `fixed` children — the rain would end up scoped to (and clipped by) the
 * scrolling column instead of the screen. Takes no pointer events, so the
 * checklist underneath stays clickable while it falls.
 */
export default function WelcomeConfetti() {
  const reduceMotion = useReducedMotion();
  const [pieces, setPieces] = useState(null);

  useEffect(() => {
    if (reduceMotion) return;
    try {
      if (sessionStorage.getItem(ONCE_KEY)) return;
      sessionStorage.setItem(ONCE_KEY, "1");
    } catch {}
    setPieces(buildPieces());
    const t = setTimeout(() => setPieces(null), CONFETTI_MS);
    return () => clearTimeout(t);
  }, [reduceMotion]);

  if (!pieces) return null;

  return createPortal(
    <div className="fixed inset-0 z-50 overflow-hidden pointer-events-none" aria-hidden="true">
      {pieces.map((p) => (
        <ConfettiPiece key={p.id} piece={p} />
      ))}
    </div>,
    document.body
  );
}
