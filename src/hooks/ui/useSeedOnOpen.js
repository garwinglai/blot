"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Modal-local state seeded from a prop ONCE PER OPEN, never re-seeded while open.
 *
 * ⚠️ THE OBVIOUS VERSION HAS A RACE, AND EVERY EDITOR HAD IT:
 *
 *     useEffect(() => { if (isOpen) setValue(current); }, [isOpen, current]);
 *
 * That effect re-runs whenever `current` changes, including WHILE THE MODAL IS
 * OPEN. Saving a plan field revalidates the plan, so the prop lands again a
 * beat later — and if the owner has already picked something else by then, the
 * effect throws their choice away and restores the server's. The save that
 * follows sends an unchanged value and looks like nothing happened. Doing it a
 * second time works, because by then the revalidation has settled: the bug is
 * invisible except as "it only takes on the second try".
 *
 * Seeding on the open TRANSITION fixes it: props initialise the field, and from
 * then until close the owner owns it.
 *
 * @param {boolean} isOpen
 * @param {*} seed — the value to adopt each time the modal opens
 * @returns {[*, Function]} the usual [value, setValue]
 */
export function useSeedOnOpen(isOpen, seed) {
  const [value, setValue] = useState(seed);
  const wasOpen = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpen.current) setValue(seed);
    wasOpen.current = isOpen;
    // `seed` is deliberately NOT a dependency: reacting to it is the bug.
  }, [isOpen]); // eslint-disable-line react-hooks/exhaustive-deps

  return [value, setValue];
}
