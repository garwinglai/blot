"use client";

import { TUTORIAL_TASKS } from "@/lib/tutorial/tutorialScript";
import { useTutorial } from "@/contexts/TutorialContext";
import { useMetaSummary } from "./useMetaSummary";

/**
 * Which activation tasks apply to this account.
 *
 * ⚠️ ONE RULE, TWO SURFACES. The same three items are a preview inside the last
 * tutorial step (TutorialUnlockCard) and a live checklist above the composer
 * after it (TutorialTasksDock). Both filtered on `requires` with their own copy
 * of the expression, so fixing the gate in one left the other still hiding the
 * row — the kind of drift that only shows up on an account nobody tested with.
 *
 * ⚠️ `hasCampaigns` FROM /api/tutorial ONLY KNOWS ABOUT CAMPAIGNS BLOT BUILT,
 * because it is derived from our campaigns and plans tables. The owner this
 * product is for arrives already running ads, so that flag is false for exactly
 * the person "analyze a campaign you are running" was written for. The live Meta
 * count settles it.
 *
 * ⚠️ AND IT IS ONLY FETCHED WHEN A TASK DEPENDS ON IT. meta-summary reads
 * campaigns with their insights, so it is not a free call to hang off a dock that
 * sits on screen after the tutorial ends. With no gated task the key stays null
 * and nothing is requested. It is NOT additionally skipped when the DB flag is
 * true, because the count now overrules that flag in both directions.
 */
export function useTutorialTasks() {
  const { signals } = useTutorial();

  const gated = TUTORIAL_TASKS.some((t) => t.requires === "hasCampaigns");
  const meta = useMetaSummary(gated);

  const resolved = {
    ...signals,
    /**
     * ⚠️ THE LIVE META COUNT IS AUTHORITATIVE WHENEVER WE HAVE IT, AND IT
     * OVERRULES THE DB FLAG IN BOTH DIRECTIONS. The task says "a campaign you are
     * RUNNING", and /api/tutorial's `hasCampaigns` answers a looser question — it
     * is true for a campaign_plans row too, so drafting a plan (the task directly
     * above this one) would conjure an "analyze what you are running" row for
     * somebody running nothing. Against that, an owner who arrived with a full
     * Meta account and has built nothing here reads as false. One number settles
     * both, and null (Meta did not answer) falls back rather than guessing.
     */
    hasCampaigns:
      meta.campaignCount === null || meta.campaignCount === undefined
        ? Boolean(signals?.hasCampaigns)
        : meta.campaignCount > 0,
  };

  return TUTORIAL_TASKS.filter((t) => !t.requires || resolved[t.requires]);
}
