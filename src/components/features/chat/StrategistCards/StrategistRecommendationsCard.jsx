"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  SwatchIcon,
  SignalIcon,
  UserGroupIcon,
  MegaphoneIcon,
  CubeIcon,
  ChevronRightIcon,
  ExclamationCircleIcon,
  ArrowPathIcon,
} from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

const ICON_BY_KEY = {
  meta_connection: MegaphoneIcon,
  pixel: SignalIcon,
  audience: UserGroupIcon,
  brand: SwatchIcon,
  product: CubeIcon,
};

/**
 * Recommendations card — surfaces SOFT + INFO items before plan generation.
 * SOFT rows route to a panel via WorkspaceContext so the user can fix anything
 * that matters before the plan is articulated. "Proceed to plan" then hits
 * /api/strategist/intake-submit with card_type "acknowledge_recommendations"
 * — that stamps recommendations_acknowledged_at deterministically on the
 * server, then routes through the synthetic-trigger pipeline (source:
 * "intake-submit") so plan generation runs without going through intent
 * classification. Earlier versions sent the trigger string as a plain chat
 * message and the classifier labeled it plan_question / educational, which
 * stripped acknowledge_recommendations from the LLM's tool set and stalled
 * the phase at recommendations_review.
 *
 * The card is a STATIC SNAPSHOT of what blot thought at the moment of the
 * strategist turn that produced it. Rows do not change after render. When the
 * user updates data inside a panel (Meta connect, pixel default, audience
 * upload, brand-kit edit), the source dispatches one of:
 *   - meta-pixels-updated
 *   - shopify-connected
 *   - strategist:context-changed
 * The card listens for those events and POSTs /api/strategist/recommendations/
 * refresh — but ONLY to bust the conversation's strategist cache and warm it
 * with fresh data. The response is intentionally discarded; the visible row
 * list does not change. Visible feedback for "fix completed" lives in the
 * panel itself (saved indicator, OAuth modal, etc.), not here.
 *
 * Why static: the card is a checkpoint in the chat thread, not a live
 * dashboard. Rewriting it after the user moves past would silently rewrite
 * history. The freshness that matters is the strategist's NEXT TURN — that's
 * what the cache bust pre-warms, so Proceed loads the new state and the plan
 * reflects every fix the user made.
 *
 * Props:
 *   soft: Array<{ key, title, detail, panel?, panelData?, icon_key? }>
 *   conversationId?: string  (required to refresh; cache-bust disabled when absent)
 *   onProceed?: () => void   (clicked → "let's see the plan" → server runs plan gen)
 *   disabled?: boolean       (true while a stream is in-flight)
 *
 * The "Good to know" / info section was removed: profitability framing now
 * lives in the budget-recommendation chat narrative, audience capabilities
 * surface in the customer_list flow, and pixel-maturity / seasonality
 * appear in the budget reasoning rather than as a separate card row.
 */
export default function StrategistRecommendationsCard({ soft = [], conversationId, onProceed, disabled }) {
  const { openPanel } = useWorkspace();
  const lastRefreshAt = useRef(0);
  // Local pressed state — flips synchronously on click so the button shows
  // a spinner BEFORE the intake-submit POST resolves and the parent's
  // `disabled` prop catches up (stream-in-flight). Without this there's a
  // ~hundreds-of-ms window where a fast user can double-click and fire two
  // acknowledge_recommendations submits.
  const [proceeding, setProceeding] = useState(false);

  // Only the LATEST recommendations card (the one with onProceed wired up)
  // listens for live updates. Historical cards in chat scrollback stay
  // static — refreshing them would silently rewrite history the user has
  // already moved past.
  const isLatest = !!onProceed;

  const refresh = useCallback(async () => {
    if (!conversationId) return;
    // Throttle — events can fan out (multiple panels dispatch on the same
    // connect flow, focus + visibility fire together, etc.). 1.5s minimum
    // between refreshes is plenty.
    const now = Date.now();
    if (now - lastRefreshAt.current < 1500) return;
    lastRefreshAt.current = now;
    // Fire-and-forget: the endpoint busts the conversation's strategist cache
    // and pre-warms it. The response (re-classified soft/info) is intentionally
    // discarded — the card's visible rows are a static record of what blot
    // thought at the turn that produced this card, not a live dashboard.
    try {
      await fetch("/api/strategist/recommendations/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ conversation_id: conversationId }),
      });
    } catch (err) {
      console.warn("[StrategistRecommendationsCard] cache refresh failed:", err.message);
    }
  }, [conversationId]);

  // Context-changed signals — fire whenever the user updates data in a panel.
  // The existing connect-success handlers (useIntegrationActions.js, etc.)
  // already dispatch these events for SWR invalidation; we piggyback.
  //
  //   - meta-pixels-updated     : dispatched after Meta connect / pixel pick
  //   - shopify-connected       : dispatched after Shopify connect succeeds
  //   - strategist:context-changed : generic channel (pixel default, audience
  //                                 upload, brand-kit edit, etc.)
  //
  // Plus focus + visibilitychange as final fallbacks so a tab return from an
  // external auth flow still triggers a refresh.
  useEffect(() => {
    if (!isLatest || typeof window === "undefined") return;
    const handler = () => refresh();
    const visHandler = () => {
      if (document.visibilityState === "visible") refresh();
    };
    window.addEventListener("meta-pixels-updated", handler);
    window.addEventListener("shopify-connected", handler);
    window.addEventListener("strategist:context-changed", handler);
    window.addEventListener("focus", handler);
    document.addEventListener("visibilitychange", visHandler);
    return () => {
      window.removeEventListener("meta-pixels-updated", handler);
      window.removeEventListener("shopify-connected", handler);
      window.removeEventListener("strategist:context-changed", handler);
      window.removeEventListener("focus", handler);
      document.removeEventListener("visibilitychange", visHandler);
    };
  }, [refresh, isLatest]);

  const handleRowClick = useCallback((row) => {
    if (!row.panel) return;
    openPanel(row.panel, row.panelData || null);
  }, [openPanel]);

  // Proceed catches the residual case where no signal fired between the
  // user's fix and them clicking Proceed (e.g. a panel uses a custom success
  // state that doesn't dispatch any of our events). Refresh first so the
  // server cache is fresh before the strategist turn fires; the refresh is
  // fire-and-forget — the strategist turn loads fresh context regardless.
  //
  // Then POST to /api/strategist/intake-submit with card_type
  // "acknowledge_recommendations" — that stamps the timestamp server-side
  // and returns a trigger_message. We pass that message to onProceed along
  // with the { source: "intake-submit", card_type } extras so the chat
  // route branches into runSyntheticTrigger (deterministic), where the
  // phase derives to plan_review because the timestamp is now set, and the
  // plan generates this turn.
  const handleProceed = useCallback(async () => {
    if (!onProceed || !conversationId || proceeding) return;
    setProceeding(true);
    refresh();
    try {
      const res = await fetch("/api/strategist/intake-submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          conversation_id: conversationId,
          card_type: "acknowledge_recommendations",
        }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.error || "acknowledge_failed");
      }
      const data = await res.json();
      const triggerMessage = data?.trigger_message || "Looks good, let's see the plan.";
      onProceed(triggerMessage, { source: "intake-submit", card_type: "acknowledge_recommendations" });
    } catch (err) {
      console.error("[StrategistRecommendationsCard] proceed failed:", err);
      // Even when the ack POST fails, keep the synthetic-trigger handshake
      // intact. Routing through the LLM path with phase=recommendations_review
      // lets the model call consult_budget_assessment / request_intake_card,
      // which re-emits the same recommendations card and traps the user in a
      // loop. runSyntheticTrigger defensively re-stamps recommendations_acked
      // when card_type === "acknowledge_recommendations", so the deterministic
      // pipeline can finish the job.
      onProceed("Looks good, let's see the plan.", {
        source: "intake-submit",
        card_type: "acknowledge_recommendations",
      });
    }
  }, [onProceed, refresh, conversationId, proceeding]);

  const isEmpty = !soft.length;
  // Historical (non-interactive) cards with nothing to show collapse to null.
  // The latest card keeps the shell + Proceed so the user can still continue
  // after their fixes resolve every row.
  if (isEmpty && !onProceed) return null;

  return (
    <div className="my-4 bg-paper border border-plum/25 rounded-xl overflow-hidden">
      <div className="px-4 pt-3 pb-2.5 border-b border-slate/10">
        <p className="text-[13px] font-semibold text-ink">
          {isEmpty ? "All clear" : "Before we review the plan"}
        </p>
        <p className="text-[12px] text-slate/65 mt-0.5">
          {isEmpty
            ? "Nothing left to address before we generate the plan."
            : "A few things worth knowing. Fix anything that matters, or continue."}
        </p>
      </div>

      {soft.length > 0 && (
        <div className="px-4 py-3 border-b border-slate/10">
          <p className="text-[11px] font-semibold text-slate/60 uppercase tracking-wider mb-2">
            Recommended fixes
          </p>
          <div className="space-y-1.5">
            {soft.map((row) => {
              const Icon = ICON_BY_KEY[row.icon_key] || ExclamationCircleIcon;
              const hasAction = row.panel != null;
              return (
                <button
                  key={row.key}
                  type="button"
                  disabled={!hasAction}
                  onClick={() => hasAction && handleRowClick(row)}
                  className={[
                    "group w-full flex items-start gap-3 px-2 py-2 -mx-2 rounded-md text-left",
                    hasAction ? "hover:bg-coal/[0.03] focus:bg-coal/[0.04] focus:outline-none cursor-pointer transition-colors" : "cursor-default",
                  ].join(" ")}
                >
                  <Icon className="w-4 h-4 text-plum/70 shrink-0 mt-0.5" />
                  <div className="flex-1 min-w-0">
                    <p className="text-[13px] font-medium text-ink">{row.title}</p>
                    {row.detail && (
                      <p className="text-[12px] text-slate/70 mt-0.5 leading-snug">{row.detail}</p>
                    )}
                  </div>
                  {hasAction && (
                    <ChevronRightIcon className="w-3.5 h-3.5 text-slate/30 group-hover:text-ink/60 shrink-0 mt-1 transition-colors" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {onProceed && (
        <div className="px-4 py-3 flex items-center justify-between gap-3 border-t border-slate/10">
          <p className="text-[11px] text-slate/55">
            {isEmpty
              ? "Ready to generate the plan."
              : "None of these block your plan. Fix any that matter, or proceed."}
          </p>
          <button
            type="button"
            onClick={handleProceed}
            disabled={disabled || proceeding}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-plum text-cream text-[13px] font-medium hover:bg-plum/85 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
          >
            {proceeding ? (
              <>
                <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" />
                Generating plan…
              </>
            ) : (
              "Proceed to plan"
            )}
          </button>
        </div>
      )}
    </div>
  );
}
