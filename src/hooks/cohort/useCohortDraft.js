"use client";

import useSWR from "swr";
import { useCallback, useMemo, useRef, useEffect } from "react";
import {
  deriveCounts,
  isRowLocked,
  ROW_KEYS,
} from "@/lib/ads/cohortDraft/cohortDraftShape";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";

/**
 * useCohortDraft(planId)
 *
 * Reads + mutates the creative editor's draft (creative_cohort_drafts row).
 * Source of truth for Phase 5C's 3-column UI. Two-way chat ↔ wizard sync
 * works by:
 *   - chat actions hit the same API → SWR revalidates here
 *   - manual wizard edits PATCH → server re-derives + persists → SWR refresh
 *
 * Skips the fetch when planId is non-UUID (guards against the
 * "manual-1776316951405" intake style ids and other transient states).
 *
 * @param {string} planId
 * @returns {{
 *   draft: object | null,             // { id, creatives, locked_state, ... }
 *   isLoading: boolean,
 *   error: Error | null,
 *   counts: { total, complete, in_progress, empty, allComplete },
 *   refresh: () => Promise<void>,
 *   saveDraft: (creatives, lockedState?) => Promise<object>,
 *   updateRow: (adIndex, rowKey, value, opts?) => Promise<object>,
 *   toggleLockRemote: (adIndex, rowKey) => Promise<object>,
 *   resetDraft: () => Promise<void>,
 *   isLocked: (adIndex, rowKey) => boolean,
 * }}
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v) => typeof v === "string" && UUID_PATTERN.test(v);

async function fetchDraft(planId) {
  const res = await fetch(`/api/cohort-drafts/${encodeURIComponent(planId)}`);
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body?.error || `Failed to load draft (${res.status})`);
  }
  return res.json();
}

export function useCohortDraft(planId) {
  const validId = isUuid(planId) ? planId : null;

  // Server-side state transitions (confirm_creative_plan → status=generating,
  // runBatch → per-ad writes → status=ready_for_edit) don't auto-propagate
  // to SWR. Without polling, the UI sits on stale data forever — user clicks
  // through chat, the cohort row updates server-side, but CreativeTab never
  // sees it. Poll on a phase-status-conditional cadence:
  //   - discussing  → 3s (catches discussing → generating transition the
  //                   moment confirm_creative_plan fires)
  //   - generating  → 2s (per-ad progress updates as runBatch writes rows)
  //   - ready/approved → 0 (stable state, stop the polling)
  // refreshInterval as a function gets the latest fetched data, so we can
  // gate cheaply without lifting state up.
  const { data, error, isLoading, mutate } = useSWR(
    validId ? ["cohort-draft", validId] : null,
    () => fetchDraft(validId),
    {
      revalidateOnFocus: false,
      dedupingInterval: 1_000,
      refreshInterval: (latest) => {
        const phase = getPhaseState(latest?.draft?.locked_state);
        if (phase.status === PHASE_STATUSES.GENERATING) return 2_000;
        if (phase.status === PHASE_STATUSES.DISCUSSING) return 3_000;
        return 0;
      },
    },
  );

  const draft = data?.draft || null;

  // ── Computed
  const counts = useMemo(
    () => deriveCounts(draft?.creatives || []),
    [draft?.creatives],
  );

  // Detect the generating → ready_for_edit transition. When polling catches
  // the flip, runBatch has just inserted the post-generation chat message
  // server-side, but the chat panel's SWR cache has no idea — its key is
  // /api/conversations/${id}, polled on focus only. Fire a window event so
  // useChat can mutate() its messages and pick up the completion message.
  // Without this, generation finishes but chat stays silent.
  const prevStatusRef = useRef(null);
  useEffect(() => {
    const currStatus = getPhaseState(draft?.locked_state).status;
    if (
      prevStatusRef.current === PHASE_STATUSES.GENERATING
      && currStatus === PHASE_STATUSES.READY_FOR_EDIT
    ) {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("blot:generation-complete", {
          detail: { planId: validId },
        }));
      }
    }
    prevStatusRef.current = currStatus;
  }, [draft?.locked_state, validId]);

  // Revalidate when any chat turn finishes. Blot's creative-phase tools
  // (apply_field_revision, regenerate_single_ad, etc.) write straight to
  // creative_cohort_drafts mid-stream and don't trigger our refresh-
  // interval poll (which pauses in ready_for_edit). useChat fires this
  // event from its finally block; we just refetch.
  useEffect(() => {
    if (typeof window === "undefined" || !validId) return;
    function onChatTurnComplete() {
      mutate();
    }
    window.addEventListener("blot:chat-turn-complete", onChatTurnComplete);
    return () => window.removeEventListener("blot:chat-turn-complete", onChatTurnComplete);
  }, [validId, mutate]);

  // The canvas editor committed an edited ad image (Edit button on the asset →
  // "Update creative"). It saved a new asset, rebound the ad server-side, and
  // handed back the fresh draft. Absorb it directly so the editor shows the new
  // image without a refetch round-trip. Scoped to this plan.
  useEffect(() => {
    if (typeof window === "undefined" || !validId) return;
    function onAdImageUpdated(e) {
      if (e?.detail?.planId !== validId) return;
      if (e.detail.draft) mutate({ draft: e.detail.draft }, { revalidate: false });
      else mutate();
    }
    window.addEventListener("blot:ad-image-updated", onAdImageUpdated);
    return () => window.removeEventListener("blot:ad-image-updated", onAdImageUpdated);
  }, [validId, mutate]);

  // ── Mutation: bulk save (PUT)
  const saveDraft = useCallback(
    async (creatives, lockedState) => {
      if (!validId) throw new Error("Invalid planId");
      const res = await fetch(`/api/cohort-drafts/${encodeURIComponent(validId)}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ creatives, locked_state: lockedState }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `Save failed (${res.status})`);
      }
      const json = await res.json();
      // Optimistic update + revalidation
      await mutate({ draft: json.draft }, { revalidate: false });
      return json.draft;
    },
    [validId, mutate],
  );

  // ── Mutation: single-row patch
  const updateRow = useCallback(
    async (adIndex, rowKey, value, opts = {}) => {
      if (!validId) throw new Error("Invalid planId");
      if (!ROW_KEYS.includes(rowKey)) {
        throw new Error(`Unknown row_key: ${rowKey}`);
      }
      const payload = { row_key: rowKey, value };
      if (typeof opts.lock === "boolean") payload.lock = opts.lock;

      const res = await fetch(
        `/api/cohort-drafts/${encodeURIComponent(validId)}/rows/${adIndex}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        },
      );
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || `Patch failed (${res.status})`);
      }
      const json = await res.json();
      await mutate({ draft: json.draft }, { revalidate: false });
      return json.draft;
    },
    [validId, mutate],
  );

  const toggleLockRemote = useCallback(
    async (adIndex, rowKey) => {
      const currentlyLocked = isRowLocked(draft?.locked_state, adIndex, rowKey);
      // Re-send the existing value so server's applyRowUpdate is a no-op
      // and only the lock flips. This keeps the API surface single (PATCH
      // is both row write + lock flip) without inventing a separate route.
      const adIdx = adIndex;
      const creative = (draft?.creatives || []).find((c) => c?.ad_index === adIdx);
      const value = _currentValueForRow(creative, rowKey);
      return updateRow(adIdx, rowKey, value, { lock: !currentlyLocked });
    },
    [draft, updateRow],
  );

  // ── Reset (delete)
  const resetDraft = useCallback(async () => {
    if (!validId) return;
    const res = await fetch(`/api/cohort-drafts/${encodeURIComponent(validId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body?.error || `Reset failed (${res.status})`);
    }
    await mutate({ draft: null }, { revalidate: false });
  }, [validId, mutate]);

  const refresh = useCallback(async () => {
    await mutate();
  }, [mutate]);

  const isLocked = useCallback(
    (adIndex, rowKey) => isRowLocked(draft?.locked_state, adIndex, rowKey),
    [draft?.locked_state],
  );

  return {
    draft,
    isLoading: !!isLoading,
    error: error || null,
    counts,
    refresh,
    saveDraft,
    updateRow,
    toggleLockRemote,
    resetDraft,
    isLocked,
  };
}

// ── Internal helper ──────────────────────────────────────────────────────

/**
 * Read the current value of a row from a creative — used by
 * toggleLockRemote so we can resend it unchanged while just flipping the
 * lock. Mirrors the cases in applyRowUpdate.
 */
function _currentValueForRow(creative, rowKey) {
  if (!creative) return null;
  switch (rowKey) {
    case "angle":
      return creative.angle || null;
    case "hook":
      return creative.hook || null;
    case "asset":
      return creative.asset_id || null;
    case "cta":
      return creative.cta || null;
    case "copy":
      return creative.copy || null;
    default:
      return null;
  }
}

export const __test__ = { _currentValueForRow };
