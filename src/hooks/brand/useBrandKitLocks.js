"use client";

import { useCallback, useMemo } from "react";
import { clampLocks, normalizeLocks, toggleItemLock, toggleLock, toggleFactKindLock, toggleFactLock } from "@/lib/brand/lockedFields";

/**
 * The brand kit's locks, as the tabs use them. Saved through the same debounced
 * `update` as every other field, so a lock rides the normal brand-kit save.
 *
 * Removing a "What it does" item also drops its lock, so the same words typed
 * back later start unlocked.
 */
export function useBrandKitLocks(brandKit, update) {
  const raw = brandKit?.locked_fields;
  const lockedFields = useMemo(() => normalizeLocks(raw), [raw]);

  const toggle = useCallback((field) => update("locked_fields", toggleLock(raw, field)), [raw, update]);
  const toggleItem = useCallback((item) => update("locked_fields", toggleItemLock(raw, item)), [raw, update]);
  // Business Context: a whole section by kind, or one fact by id.
  const toggleFactKind = useCallback((kind) => update("locked_fields", toggleFactKindLock(raw, kind)), [raw, update]);
  const toggleFact = useCallback((id) => update("locked_fields", toggleFactLock(raw, id)), [raw, update]);

  const updateValueProps = useCallback((items) => {
    update("value_props", items);
    const kept = clampLocks(raw, items);
    if (kept.value_props.length !== normalizeLocks(raw).value_props.length) update("locked_fields", kept);
  }, [raw, update]);

  return {
    lockedFields, toggleLock: toggle, toggleValuePropLock: toggleItem, updateValueProps,
    toggleFactKindLock: toggleFactKind, toggleFactLock: toggleFact,
  };
}
