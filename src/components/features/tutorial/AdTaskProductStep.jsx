"use client";

import { Button } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { useWorkspace } from "@/contexts/WorkspaceContext";
import { AD_TASK } from "@/lib/tutorial/tutorialScript";
import { OFFER_TYPES } from "@/lib/tutorial/tutorialSteps";
import { useTutorialJobs } from "./useTutorialJobs";


/**
 * The ad task's first step when there is nothing to advertise yet: pull 3
 * products off the site, or add one by hand in Products (unlocked and glowing,
 * since the task started).
 *
 * A service, software or app has no product pages to read, so it is sent
 * straight to adding its offer by hand. The pull is still there for the rest.
 *
 * The pull is the same job the old tutorial ran (useTutorialJobs, capped at 3 in
 * scrape-products), so its failure survives a reload (serverProductScanFailure).
 */
export default function AdTaskProductStep() {
  const { signals } = useTutorial();
  const { openPanel } = useWorkspace();
  const jobs = useTutorialJobs();
  const offer = OFFER_TYPES.has(signals?.businessType);
  const addByHand = () => openPanel("products");

  if (jobs.products === "running") {
    return (
      <p className="flex items-center gap-2 text-[14px] text-slate">
        <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-plum/30 border-t-plum" aria-hidden="true" />
        {AD_TASK.pulling}
      </p>
    );
  }

  const failed = jobs.products === "failed";
  const reason = !jobs.hasSite ? "no_site" : jobs.productsError;
  const message = failed || !jobs.hasSite
    ? AD_TASK.failed[reason] || AD_TASK.failed.other
    : offer ? AD_TASK.needOffer : AD_TASK.needProduct;
  /**
   * ⚠️ No retry on a failed pull (owner's call 2026-10-09). The pull starts at
   * signup, so by the step a failure has already cost the wait once; the way on
   * is adding a product by hand. The button stays only for an account the
   * signup pull never ran for.
   */
  const canPull = jobs.hasSite && !offer && !failed;

  return (
    <div>
      <p className="text-[14px] text-ink">{message}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {canPull && (
          <Button size="sm" onClick={jobs.startProductScan}>
            {AD_TASK.pull}
          </Button>
        )}
        <Button size="sm" variant={canPull ? "outline" : "primary"} onClick={addByHand}>
          {AD_TASK.addByHand}
        </Button>
      </div>
    </div>
  );
}
