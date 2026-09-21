"use client";

import useSWR from "swr";
import { useCallback, useMemo, useRef, useEffect } from "react";
import {
  deriveCounts,
  isRowLocked,
  makeBlankCreative,
  ROW_KEYS,
} from "@/lib/ads/cohortDraft/cohortDraftShape";
import { getPhaseState, PHASE_STATUSES } from "@/lib/ai/agents/blot/creativePhase/phaseState";
import { isLeaseStale } from "@/lib/ai/agents/blot/creativePhase/generation/leaseFreshness";
import { broadcastPlanAdsUpdate } from "./planAdsBroadcast";
import { revalidateAssets } from "@/hooks/brand/useAssets";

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
 *   addAd: (adSetIndex?, opts?) => Promise<object>,
 *   deleteAd: (adIndex) => Promise<object>,
 *   updateRow: (adIndex, rowKey, value, opts?) => Promise<object>,
 *   toggleLockRemote: (adIndex, rowKey) => Promise<object>,
 *   resetDraft: () => Promise<void>,
 *   isLocked: (adIndex, rowKey) => boolean,
 * }}
 */

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v) => typeof v === "string" && UUID_PATTERN.test(v);

/**
 * How many times one mount will chain run-generation before letting go. Each
 * pass is a full function invocation, so this is a very large cohort's worth of
 * work — it exists only so a server bug that always answers `incomplete` can't
 * spin a browser tab forever. Hitting it leaves the draft in `generating`, which
 * the cron then settles.
 */
const MAX_GENERATION_PASSES = 12;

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

  // ── Drive the build ────────────────────────────────────────────────────
  //
  // A draft in `generating` is a durable statement that ads are owed, not proof
  // that anything is building them. Nothing runs creative generation in the
  // background any more (it can't survive on serverless — see generationLease.js),
  // so whoever is looking at the draft is responsible for making sure a run is
  // in flight. That is what makes a build orphaned by a closed laptop or a
  // dropped connection resume the moment the owner opens the page.
  //
  // Calling this more than necessary is harmless and expected: the server's lease
  // means only one run ever builds, and everyone else is told `held`. The guard
  // below is purely to avoid pointless requests from THIS tab.
  //
  // `incomplete` means the run filled what it could and more boxes remain — a
  // cohort too big for one function invocation. We immediately go again, which
  // is how the build finishes without ever needing a single long-running job.
  // Re-derived from every poll, which is what makes this self-healing rather
  // than one-shot: when the run that holds the lease dies, its heartbeat stops,
  // the next poll shows a stale lease, and that dep change re-fires this effect.
  // Without watching the lease, a tab that was told "someone else is building"
  // would never look again, and a build orphaned right after would sit until the
  // cron swept it.
  const runningRef = useRef(false);
  const phase = getPhaseState(draft?.locked_state);
  const phaseStatus = phase.status;
  // A plain boolean, recomputed each poll, so the effect's dependency flips at
  // exactly the moment the owner is declared dead — no timers, no object deps.
  const leaseIsStale = isLeaseStale(phase.generation_lease);
  useEffect(() => {
    if (!validId || phaseStatus !== PHASE_STATUSES.GENERATING) return;
    if (runningRef.current) return;
    // Someone is provably alive and building. Leave them to it.
    if (!leaseIsStale) return;

    let canceled = false;
    runningRef.current = true;
    (async () => {
      try {
        // Chain until the server says there's nothing left for us to drive.
        for (let pass = 0; pass < MAX_GENERATION_PASSES && !canceled; pass++) {
          const res = await fetch(`/api/cohort-drafts/${encodeURIComponent(validId)}/run-generation`, {
            method: "POST",
          });
          if (!res.ok) break;
          const body = await res.json().catch(() => ({}));
          await mutate();
          if (!body?.incomplete) break;
        }
      } catch {
        // Network blip. The poll keeps running and this effect re-fires on the
        // next status read, so a failed kick retries on its own.
      } finally {
        runningRef.current = false;
      }
    })();

    return () => { canceled = true; };
  }, [validId, phaseStatus, leaseIsStale, mutate]);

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
      /**
       * ⚠️ THE ASSET LIBRARY HAS TO HEAR ABOUT THIS TOO, AND IT USED NOT TO.
       *
       * This is the exact moment a batch's images become `assets` rows — written
       * server-side by runBatch, so no client cache knows. The assets cache is fetched
       * once on page load and configured `revalidateOnFocus: false` with a 60s dedupe,
       * so it never refetches on its own. The result: every placement preview rendered
       * "No 1/1 asset — Drop a 1:1 or 4:5 asset on this ad" for ads that had just been
       * built, until the dedupe lapsed and it "blinked in", or the owner reloaded.
       * Reported live 2026-09-10 on a two-ad build where both images existed.
       *
       * Fired before the event below for the same reason AdRegenerationApprovalCard
       * does it: the listeners swap the real preview in, so a refresh after them is a
       * refresh the owner watches happen.
       */
      revalidateAssets();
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

  // ── Mutation: add / remove one ad (the Ads page's "Add ad" + per-ad delete)
  //
  // These go through /api/plans/:id/ads rather than the bulk PUT because adding
  // an ad is a strategy change, not a blank append: the route also moves the
  // plan's ad count and records the change in the chat's edit ledger so Blot
  // re-checks the budget split. See lib/ads/cohortDraft/manualAdEdit.
  //
  // Both write the change into the cache BEFORE the request so the new row shows
  // up in the nav on click instead of after the round trip. `_pending` is a
  // client-only marker (the server builds its own row) that the nav renders as a
  // spinner, so the placeholder never reads as a finished, empty ad.
  //
  // The optimistic row has to survive a POLL THAT WAS ALREADY IN FLIGHT when the
  // user clicked. This hook polls every 2-3s while discussing/generating, so a
  // GET issued a moment before the click resolves a moment after it and writes a
  // draft that predates the new ad — the row appears, then vanishes. `mutate`
  // with the optimistic value inside `optimisticData` (rather than a bare cache
  // write) makes SWR treat the whole request as one mutation, so it discards any
  // fetch that started before it. Every mutate here is awaited on the same key so
  // the last word is always the server's row.
  const addAd = useCallback(
    async (adSetIndex = 0, { landingUrl = null, onOptimistic = null } = {}) => {
      if (!validId) throw new Error("Invalid planId");
      const creatives = draft?.creatives || [];
      const adIndex = creatives.reduce((m, c) => Math.max(m, c?.ad_index ?? -1), -1) + 1;
      const optimistic = {
        ...makeBlankCreative({ ad_index: adIndex, ad_set_index: adSetIndex, landing_url: landingUrl }),
        _pending: true,
      };
      const optimisticDraft = {
        draft: { ...(draft || { plan_id: validId, locked_state: {} }), creatives: [...creatives, optimistic] },
      };
      const pending = mutate(
        (async () => {
          const res = await fetch(`/api/plans/${validId}/ads`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ad_set_index: adSetIndex }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body?.error || `Add failed (${res.status})`);
          if (!body?.draft?.creatives?.some((c) => c?.ad_index === body.ad_index)) {
            // The write reported success but the row isn't in what came back —
            // fail loudly rather than leave a box the user can see but the push
            // will never find.
            throw new Error("The ad was not saved. Try again.");
          }
          return body;
        })(),
        {
          optimisticData: optimisticDraft,
          populateCache: (body) => ({ draft: body.draft }),
          rollbackOnError: true,
          revalidate: false,
        },
      );
      // Focus the new box only AFTER optimisticData has hit the cache (mutate
      // applies it synchronously, before this line). Writing `?ad=N` first — the
      // obvious order — points the URL at an index that doesn't exist yet, and
      // the staged view's snap-down effect bounces the focus back to ad 1.
      onOptimistic?.(adIndex);

      const data = await pending;
      broadcastPlanAdsUpdate(validId, data, { includeDraft: false });
      return data;
    },
    [validId, draft, mutate],
  );

  const deleteAd = useCallback(
    async (adIndex) => {
      if (!validId) throw new Error("Invalid planId");
      const creatives = draft?.creatives || [];
      const optimisticDraft = {
        draft: { ...(draft || {}), creatives: creatives.filter((c) => c?.ad_index !== adIndex) },
      };
      const data = await mutate(
        (async () => {
          const res = await fetch(`/api/plans/${validId}/ads`, {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ad_index: adIndex }),
          });
          const body = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(body?.error || `Remove failed (${res.status})`);
          return body;
        })(),
        {
          optimisticData: optimisticDraft,
          populateCache: (body) => ({ draft: body.draft }),
          rollbackOnError: true,
          revalidate: false,
        },
      );
      broadcastPlanAdsUpdate(validId, data, { includeDraft: false });
      return data;
    },
    [validId, draft, mutate],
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
    addAd,
    deleteAd,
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
