"use client";

import { LockToggle, lockPropsFor } from "../../brand/LockToggle";

/** A Brand tab section heading with its lock beside it, when the kit can lock. */
export default function LockableHeading({ brandKit, field, title, lockLabel }) {
  const lock = lockPropsFor(brandKit, field, lockLabel);
  return (
    <div className="flex items-center gap-1.5 mb-4">
      <h2 className="text-lg font-medium text-ink">{title}</h2>
      {lock && <LockToggle {...lock} />}
    </div>
  );
}
