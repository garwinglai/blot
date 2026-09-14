"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Modal-local state seeded from a prop once per open, never re-seeded while open.
 *
 * ⚠️ An effect that depends on the prop races. Saving a plan field revalidates
 * the plan, so the prop lands again while the modal is open and overwrites the
 * owner's newer pick, and the next save sends an unchanged value. Seeding on the
 * open transition means the owner owns the field until close.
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
