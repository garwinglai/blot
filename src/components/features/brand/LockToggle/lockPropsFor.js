import { isLocked } from "@/lib/brand/lockedFields";

/**
 * LockToggle's props for one field of a brand kit, or null when the kit cannot
 * lock (the pre-signup panel hands in no `toggleLock`).
 */
export function lockPropsFor(brandKit, field, label) {
  if (typeof brandKit?.toggleLock !== "function") return null;
  return {
    locked: isLocked(brandKit.lockedFields, field),
    label,
    onToggle: () => brandKit.toggleLock(field),
  };
}
