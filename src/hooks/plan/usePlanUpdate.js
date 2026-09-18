"use client";

import { useCallback } from "react";
import { useSWRConfig } from "swr";
import { deepMergePlanData } from "@/lib/ads/plan/planEditTransforms";
import { campaignPlanKey, planCacheId } from "@/hooks/campaign/campaignPlanKey";
import { refreshCampaignsList } from "@/hooks/campaign/campaignsListKey";

/**
 * Save a plan_data patch and repaint the page NOW, not when the server answers.
 *
 * ⚠️ THE EDIT IS APPLIED LOCALLY FIRST, WITH THE SERVER'S OWN MERGE FUNCTION.
 * Every settings page used to write the PATCH's RESPONSE into the cache, so a
 * toggle sat on its old value for the whole round trip and the owner clicked it
 * twice. The fix is not a spinner: the answer is already known, because the edit
 * transforms are pure and `deepMergePlanData` is exactly what the route runs
 * (see /api/plans/[id]). Computing it here can't drift from the server — it is
 * the same function over the same inputs.
 *
 * The response still lands when it arrives, because the server does things the
 * client cannot: bumping versions, appending the edit ledger, and re-deriving
 * budget-shaped fields on a `regenerate` pass. Optimistic is the first paint,
 * never the last word.
 *
 * ⚠️ A FAILED SAVE PUTS THE OLD PLAN BACK AND RETHROWS. Without the rollback an
 * optimistic UI is a liar: the setting would keep showing a value Meta was never
 * told about. The rethrow is what keeps an editing modal open on its error
 * instead of closing over a save that did not happen.
 */
export function usePlanUpdate({ plan, campaignId = null }) {
  const { mutate } = useSWRConfig();
  // The key the plan was loaded under. The ad page does not know the campaign id
  // it was keyed by, so it falls back to matching the shape — there is only ever
  // one plan open.
  const key = campaignPlanKey(planCacheId({ campaignId, plan })) || matchesAnyPlanKey;

  return useCallback(async (partial, options = {}) => {
    if (!plan?.id) throw new Error("Plan id missing");
    if (!partial || Object.keys(partial).length === 0) return null;

    const previous = plan;
    const optimistic = { ...plan, plan_data: deepMergePlanData(plan.plan_data || {}, partial) };
    await mutate(key, { plan: optimistic }, { revalidate: false });

    try {
      const body = { plan_data: partial };
      if (options.regenerate) body.regenerate = options.regenerate;
      const res = await fetch(`/api/plans/${plan.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.plan) throw new Error(data?.error || `Save failed (${res.status})`);

      await mutate(key, { plan: data.plan }, { revalidate: false });
      // The campaign list sorts by plan_updated_at and the PATCH bumps it, so
      // refetch to re-sort the edited plan to the top.
      refreshCampaignsList();
      // A manual strategic edit is recorded in the edit LEDGER. Nudge the chat's
      // ledger card to reflect the new entry.
      if (data.edit_ledger && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("blot:ledger-updated", { detail: { ledger: data.edit_ledger } }));
      }
      return data.plan;
    } catch (err) {
      await mutate(key, { plan: previous }, { revalidate: false });
      throw err;
    }
  }, [plan, key, mutate]);
}

const matchesAnyPlanKey = (k) =>
  typeof k === "string" && k.startsWith("/api/campaigns/") && k.endsWith("/plan");
