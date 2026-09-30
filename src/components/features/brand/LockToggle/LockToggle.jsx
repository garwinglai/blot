"use client";

import { LockClosedIcon, LockOpenIcon } from "@heroicons/react/24/outline";
import { IconButton, useFieldsReadOnly } from "@/components/ui";

/**
 * Lock a brand kit field so a website re-import leaves it as the owner saved it.
 *
 * Renders nothing without `onToggle` or on a read-only panel. The pre-signup
 * panel shares these fields and has no re-import, so it passes no handler.
 */
export default function LockToggle({ locked = false, label, onToggle, className = "" }) {
  const readOnly = useFieldsReadOnly();
  if (readOnly || !onToggle) return null;
  return (
    <IconButton
      icon={locked ? LockClosedIcon : LockOpenIcon}
      label={`${locked ? "Unlock" : "Lock"} ${label}`}
      aria-pressed={locked}
      variant={locked ? "ghost" : "subtle"}
      size="xs"
      onClick={onToggle}
      className={className}
    />
  );
}
