"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useReducedMotion } from "motion/react";
import ConfettiPiece from "./ConfettiPiece";
import { buildPieces, CONFETTI_MS } from "./confettiPieces";

/**
 * Blot marks raining down. Plays once on mount, then unmounts itself so nothing
 * keeps ticking behind the page.
 *
 * ⚠️ Mounting is the trigger, and the caller owns "once" (no internal guard
 * here). The welcome tutorial, for example, mounts it on the locked-to-unlocked
 * transition and never again.
 *
 * The pieces are built in an effect rather than at render because they are
 * randomised, so a server pass would hydrate into different positions.
 *
 * Portaled to the body because callers animate transforms, and a transformed
 * ancestor becomes the containing block for `fixed` children — the rain would
 * end up scoped to (and clipped by) the scrolling column instead of the screen.
 * Takes no pointer events, so everything underneath stays clickable.
 */
export default function Confetti() {
  const reduceMotion = useReducedMotion();
  const [pieces, setPieces] = useState(null);

  useEffect(() => {
    if (reduceMotion) return undefined;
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
    document.body,
  );
}
