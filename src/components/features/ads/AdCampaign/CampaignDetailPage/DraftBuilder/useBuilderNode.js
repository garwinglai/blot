"use client";

import { useCallback } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Which node of the tree is open, mapped onto the shared URL params `?step=`,
 * `?adset=`, and `?ad=`. No state of its own.
 *
 * ⚠️ Keep using those params. `?ad=` is what the chat reads to scope advice to
 * the ad on screen (pageContext.active_ad_index), and `blot:plan-step`
 * deep-links by `step`. A separate `?node=` param would drift from both, and
 * Blot would answer about the wrong ad.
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
