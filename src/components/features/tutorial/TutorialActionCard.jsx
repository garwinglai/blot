"use client";

import { CheckCircleIcon } from "@heroicons/react/24/solid";
import { ExclamationCircleIcon, MinusCircleIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui";
import { hostOf } from "@/lib/utils/webUrl";
import { useTutorial } from "@/contexts/TutorialContext";
import { useTutorialJobs } from "./useTutorialJobs";
import TutorialDoneRow from "./TutorialDoneRow";
import TutorialSiteMark from "./TutorialSiteMark";

/**
 * The two "yes, go and do that" cards: read my site for products, read my
 * landing page. One button each, and the work carries on after the card is done
 * with.
 *
 * It collapses to one row once answered — see TutorialDoneRow for why.
 *
 * ⚠️ EXCEPT WHEN IT FAILED, WHICH IS THE ONE STATE THAT STILL WANTS SOMETHING.
 * A failure carries an explanation and a skip, so it collapses to a row PLUS
 * those — hiding the way out of a step that cannot complete would be the trap
 * this whole flow is built to avoid.
 */
export default function TutorialActionCard({ stepId, card }) {
  const { progress, skipStep, signals } = useTutorial();
  const jobs = useTutorialJobs();
  // Shown inline in the subline rather than stacked above the title — see the
  // note on the card's layout below.
  const host = hostOf(signals?.siteUrl);

  const isProducts = stepId === "site_scan";
  const status = isProducts ? jobs.products : jobs.page;
  const error = isProducts ? jobs.productsError : jobs.pageError;
  const start = isProducts ? jobs.startProductScan : jobs.startPageScan;

  const pressed = Boolean(progress?.done?.[stepId]);
  const skipped = Boolean(progress?.skipped?.[stepId]);
  const failed = status === "failed";

  // ⚠️ NAMED, NOT APOLOGISED FOR. "Something went wrong" tells the owner nothing
  // they can act on, and two of these three are things only they can fix.
  const reason =
    !jobs.hasSite
      ? "I do not have a website on file for you. Add one in Brand and I can do this later."
      : error === "empty"
        ? "I could not read products off your site. You can add them by hand in the Products panel."
        : error === "billing"
          ? "This needs credits you do not have right now. Pick a plan and I will run it."
          : error
            ? "That did not work. You can try again from the panel any time."
            : null;

  if (skipped) {
    return (
      <TutorialDoneRow icon={MinusCircleIcon} tone="text-slate">
        Skipped. You can do this any time.
      </TutorialDoneRow>
    );
  }

  if (pressed && !failed) {
    return (
      <TutorialDoneRow icon={status === "done" ? CheckCircleIcon : null} tone={status === "done" ? "text-plum" : "text-slate"}>
        {status === "done" ? card.doneLabel : card.running}
      </TutorialDoneRow>
    );
  }

  if (pressed && failed) {
    return (
      <div className="mt-2">
        <TutorialDoneRow icon={ExclamationCircleIcon} tone="text-apricot">{reason}</TutorialDoneRow>
        <button
          type="button"
          onClick={() => skipStep(stepId)}
          className="mt-1.5 ml-6 text-[12px] text-slate underline underline-offset-2 hover:text-ink transition-colors"
        >
          {card.skipLabel}
        </button>
      </div>
    );
  }

  /**
   * ⚠️ ONE ROW, NOT A STACKED CARD. This was a logo block, a name, a domain, a
   * title, a two-line paragraph and a button on its own line — six stacked
   * elements and most of the composer's height, for a question with one answer.
   * Two of these appear back to back at the very start of the walkthrough, before
   * the owner has seen anything Blot can do, so their size was the first
   * impression the product made.
   *
   * ⚠️ THE DOMAIN STAYS. It is the reason this reads as a question about their
   * business rather than a consent dialog (see TutorialSiteMark) — it just shares
   * the subline with the explanation instead of owning two lines above it.
   *
   * `flex-wrap` plus `basis-full` on the failure block: the button drops under the
   * text in a narrow panel rather than crushing it, and the no-site explanation
   * always gets its own line.
   */
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-slate/25 bg-raised px-3 py-2.5">
      {/* Whose site this is about. See TutorialSiteMark. */}
      <TutorialSiteMark />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] font-medium text-ink">{card.title}</p>
        <p className="text-[11px] leading-snug text-slate">
          {host ? `${host} · ` : ""}{card.body}
        </p>
      </div>

      <Button size="sm" className="shrink-0" onClick={start} disabled={!jobs.hasSite}>
        {card.cta}
      </Button>

      {!jobs.hasSite && (
        <div className="basis-full">
          <p className="text-[12px] text-apricot">{reason}</p>
          <button
            type="button"
            onClick={() => skipStep(stepId)}
            className="mt-1.5 text-[12px] text-slate underline underline-offset-2 hover:text-ink transition-colors"
          >
            {card.skipLabel}
          </button>
        </div>
      )}
    </div>
  );
}
