import RunProgress, { FIRST_STEP } from "@/components/features/tools/RunProgress";

/**
 * What the visitor sees while the report page's own server component resolves.
 *
 * ⚠️ WITHOUT THIS THE ROUTE OPENS ON NOTHING. The page is async — it reads the run
 * to work out which checkpoints to show — so there is a real gap between the
 * click and the first paint, on top of the request that follows it. A blank
 * screen there is the worst possible moment for one: it is immediately after the
 * visitor left their inbox, and immediately before they are told not to leave the
 * page.
 *
 * ⚠️ IT SHOWS THE SAME CHROME, NOT A GREY BOX. Same component, same heading, same
 * spinning first row — so the transition into the live version is data arriving
 * rather than the page changing shape underneath them.
 *
 * ⚠️ ONE STEP, BECAUSE ONLY ONE IS KNOWN. Which checkpoints follow depends on the
 * tool and on whether a campaign run has a CSV, and neither is known until the
 * run has been read. Showing four guessed rows and then correcting them would be
 * worse than showing the one that is true for every tool.
 */
export default function ToolReportLoading() {
  return (
    <div className="mx-auto max-w-2xl px-6 py-16 sm:py-20">
      <RunProgress steps={FIRST_STEP} activeIndex={0} />
    </div>
  );
}
