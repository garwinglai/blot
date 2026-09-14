"use client";

import { TUTORIAL_TASKS } from "@/lib/tutorial/tutorialScript";
import { useTutorial } from "@/contexts/TutorialContext";
import { useMetaSummary } from "./useMetaSummary";

/**
 * Which activation tasks apply to this account.
 *
 * ⚠️ One rule, shared by both surfaces that show these three items
 * (TutorialUnlockCard and TutorialTasksDock). Both filter on the same
 * `requires` expression from here, so the gate cannot drift between them.
 *
 * ⚠️ `hasCampaigns` from /api/tutorial only knows about campaigns Blot built.
 * The owner this product is for often arrives already running ads elsewhere, so
 * that flag alone would read false for exactly the person "analyze a campaign
 * you are running" is written for. The live Meta count settles it.
 *
 * Only fetched when a task actually depends on it, since meta-summary reads
 * campaigns with their insights and is not free to leave running after the
 * tutorial ends.
 */
export function useTutorialTasks() {
  const { signals } = useTutorial();

  const gated = TUTORIAL_TASKS.some((t) => t.requires === "hasCampaigns");
  const meta = useMetaSummary(gated);

  const resolved = {
    ...signals,
    /**
     * ⚠️ The live Meta count overrules the DB flag in both directions when we
     * have it. `hasCampaigns` from /api/tutorial is true for a campaign_plans
     * row alone (drafted, not necessarily running), and false for an owner who
     * arrived with a full Meta account and built nothing here. Null (Meta did
     * not answer) falls back to the DB flag rather than guessing.
     */
    hasCampaigns:
      meta.campaignCount === null || meta.campaignCount === undefined
        ? Boolean(signals?.hasCampaigns)
        : meta.campaignCount > 0,
  };

  return TUTORIAL_TASKS.filter((t) => !t.requires || resolved[t.requires]);
}
