"use client";

import { useCallback } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Which node of the tree is open, mapped onto the URL params the app already
 * had. There is no new state and no new query key: `?step=` was the wizard's
 * four sections, `?adset=` was the ad-set rail, `?ad=` was the creative nav.
 *
 * ⚠️ REUSING THEM IS THE POINT. `?ad=` is what the chat reads to scope advice
 * to the ad on screen (pageContext.active_ad_index), and `blot:plan-step`
 * deep-links by `step`. A fresh `?node=` param would have left both pointing at
 * the old scheme while the UI moved — the kind of drift nothing tells you about
 * until Blot answers a question about the wrong ad.
 *
 * Reads through useSearchParams rather than window.location so a replaceState
 * write re-renders (Next patches the History API to feed the router). Writes
 * with replaceState, not a router push: the panel and the chat scope share this
 * URL, and a navigation cycle would remount both.
 *
 * `viewedStep` and its setter stay owned by CampaignDetailContent — it syncs
 * them to the URL and reacts to the deep-link event. This only translates
 * between that step and a tree node.
 */
export function useBuilderNode({ viewedStep, setViewedStep }) {
  const searchParams = useSearchParams();

  const readParam = (key) => {
    const n = Number(searchParams?.get(key));
    return Number.isInteger(n) && n >= 0 ? n : null;
  };

  const node =
    viewedStep === "adsets"
      ? { kind: "adset", index: readParam("adset") ?? 0 }
      : viewedStep === "creative"
        ? { kind: "ad", adIndex: readParam("ad") ?? 0 }
        : viewedStep === "launch"
          ? { kind: "review" }
          // `strategy` is the Campaign Plan — Blot's reasoning, not a node of the
          // Meta tree. It sits above the tree and carries no completeness of its own.
          : viewedStep === "strategy"
            ? { kind: "strategy" }
            : { kind: "campaign" };

  const select = useCallback((next) => {
    // Write the sub-selection BEFORE the step changes, so the pane that mounts
    // reads the index the click meant rather than the one left over from the
    // last visit.
    if (typeof window !== "undefined" && (next.kind === "adset" || next.kind === "ad")) {
      const url = new URL(window.location.href);
      if (next.kind === "adset") url.searchParams.set("adset", String(next.index));
      else url.searchParams.set("ad", String(next.adIndex));
      window.history.replaceState(null, "", url.toString());
    }
    setViewedStep(
      next.kind === "adset" ? "adsets"
        : next.kind === "ad" ? "creative"
          : next.kind === "review" ? "launch"
            : next.kind === "strategy" ? "strategy"
              : "plan",
    );
  }, [setViewedStep]);

  return { node, select };
}
