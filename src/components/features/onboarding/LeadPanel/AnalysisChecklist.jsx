"use client";

import { motion } from "motion/react";
import { CheckIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";
import AnalysisWait from "./AnalysisWait";

/**
 * What Blot is doing, while it does it.
 *
 * ⚠️ THE ROWS ARE ALL PRESENT FROM FRAME ONE, greyed, rather than appearing as
 * they start. A list that grows tells the visitor nothing about how much is
 * left, so the wait feels open-ended; a list that fills in is a progress bar
 * made of sentences. Same reason the panel chrome paints before its data.
 *
 * ⚠️ A FAILED STEP STAYS ON THE LIST AND SAYS SO. Quietly dropping the landing
 * page row when the page could not be opened would leave someone looking at a
 * report with a missing half and no explanation. One line beats a mystery.
 */

/**
 * ⚠️ TWO TRACKS, BECAUSE THE WORK GENUINELY RUNS ON TWO TRACKS. As one flat list
 * this lied: "Reading your landing page" would tick while "Working out what you
 * sell" was still spinning and "Matching you to an industry" had not started,
 * which reads as steps completing at random. Nothing was wrong — the page audit
 * and the brand read are deliberately started at the same time, and the route
 * says why (waiting for the crawl would roughly double the wait). The list was
 * simply drawing concurrent work as a sequence.
 *
 * Serialising the work to match the picture was the wrong fix: it would make the
 * visitor wait twice as long so a list could fill top to bottom. Buffering the
 * events and releasing them in order was worse — it holds a step that genuinely
 * finished in a pending state, and a slow brand read would keep the page row
 * from ever ticking.
 *
 * ⚠️ WITHIN A TRACK THE ORDER IS REAL. brand runs crawl → analysis → industry
 * strictly in sequence, and competitors is last because it needs the brand read
 * to know what words to search. So each track fills top to bottom, and only the
 * tracks race each other — which the heading now says out loud.
 */
export const ANALYSIS_TRACKS = [
  {
    id: "brand",
    label: "Your brand",
    steps: [
      // ⚠️ "READING YOUR SITE" AND "READING YOUR LANDING PAGE" LOOKED LIKE THE
      // SAME JOB LISTED TWICE, and a reader asked why. They are different work:
      // this crawls many pages to learn the business, the other grades ONE page
      // on whether it converts. The labels now say which is which — the fix is
      // the label, not a tooltip explaining the label.
      /**
       * ⚠️ NO SUB-LISTS. Each step used to unfold a nested list of the facts it
       * was finding — pages read, images counted, the business name. Four rows
       * carrying twelve smaller rows under them made the panel a wall of grey
       * type at three sizes, and the reader's eye had nowhere to land. Owner's
       * call 2026-09-10: the steps alone, set large enough to read across the
       * room. Remove before adding.
       */
      { step: "crawl", label: "Reading your site to learn the business" },
      { step: "analysis", label: "Working out what you sell" },
      { step: "industry", label: "Matching you to an industry" },
      // ⚠️ A ROW HERE WITH THE FEATURE OFF WOULD NEVER TICK. The analyze stream
      // does not run the search, so the step emits no event and the checklist
      // sits on a permanent spinner. See competitorResearchEnabled.js.
      ...(COMPETITOR_RESEARCH_ENABLED
        ? [{ step: "competitors", label: "Finding who else advertises here" }]
        : []),
    ],
  },
  // ⚠️ A TRACK HERE WITH THE FEATURE OFF WOULD NEVER TICK, exactly as with
  // competitors above: the analyze stream does not measure the page, so the step
  // emits no event and a whole labelled track sits on a permanent spinner — the
  // most visible possible place for one, since it is a heading rather than a
  // row. See landingPageEnabled.js.
  ...(LANDING_PAGE_ENABLED
    ? [{
      id: "page",
      label: "Your landing page",
      // One step, and it stays its own track rather than joining the list above.
      // It is the half that finishes out of turn, so putting it anywhere in that
      // sequence is the bug this structure exists to fix.
      //
      // ⚠️ "GRADING" WAS A PROMISE THIS STEP STOPPED KEEPING. The pre-signup read
      // is a load-time measurement now, not a judgement of the page — the full
      // read moved into the app, where it is not made in front of somebody
      // watching a checklist for output they are not shown. See readLeadPageSpeed.
      // Fix the label, not the tooltip.
      steps: [{ step: "page", label: "Measuring how fast your page loads" }],
    }]
    : []),
];

/** Flattened, for the summary line and for callers that just want the count. */
export const ANALYSIS_STEPS = ANALYSIS_TRACKS.flatMap((t) => t.steps);

/**
 * ⚠️ ONE LINE, SET BIG. With the sub-lists gone there are three or four rows on
 * this panel and nothing else, so the type is sized for a person glancing at it
 * from a metre away rather than for a dense list that no longer exists.
 *
 * ⚠️ A PENDING ROW IS text-slate, NOT AN OPACITY OF IT. Every faded variant on
 * this panel (`text-silver/70`, `/50`) dimmed an already-secondary colour past
 * the point of being readable on the dark ground. The two token steps — slate
 * for not-yet, ink for now-or-done — carry the whole hierarchy.
 */
function Row({ label, event, active }) {
  const done = event?.done;
  const failed = event?.failed;

  return (
    <li className="flex items-start gap-4 py-3.5">
      <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center">
        {failed ? (
          <ExclamationTriangleIcon className="h-5 w-5 text-apricot" />
        ) : done ? (
          /* ⚠️ THE COMPLETION IS THE ONE MOMENT WORTH ANIMATING, and it earns it
             by being rare: four of these in a minute, each marking real work
             landing. Overshoot then settle, which reads as a thing snapping into
             place rather than a thing fading in. `key` on the check means it
             plays when the tick ARRIVES, not on every re-render of a done row. */
          <motion.span
            key="done"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: [0.4, 1.25, 1], opacity: 1 }}
            transition={{ duration: 0.32, ease: [0.25, 0.1, 0.25, 1], times: [0, 0.6, 1] }}
          >
            <CheckIcon className="h-5 w-5 text-sage" />
          </motion.span>
        ) : active ? (
          <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate border-t-transparent" />
        ) : (
          <span className="h-2 w-2 rounded-full bg-silver" />
        )}
      </span>
      <span className="min-w-0">
        <span className={`block text-lg ${done || active ? "text-ink" : "text-slate"}`}>{label}</span>
        {event?.status && event.status !== label && (
          <span className={`mt-0.5 block text-sm ${failed ? "text-apricot" : "text-slate"}`}>{event.status}</span>
        )}
      </span>
    </li>
  );
}

/**
 * Once there is a report to read, the list has done its job and gets out of the
 * way — one line instead of four. It does not disappear entirely: it is the
 * receipt for the minute the visitor just spent, and a failed half has to stay
 * visible or the missing tab looks like a bug rather than a page we could not open.
 */
function Summary({ steps, byStep }) {
  const failed = steps.filter(({ step }) => byStep[step]?.failed);
  const done = steps.filter(({ step }) => byStep[step]?.done && !byStep[step].failed).length;

  return (
    <p className="flex items-center gap-2 text-sm text-slate">
      <CheckIcon className="h-4 w-4 shrink-0 text-sage" />
      <span>
        {done} of {steps.length} done
        {failed.length > 0 && (
          <span className="text-apricot">
            {" "}
            &middot; {failed.map((f) => f.label.toLowerCase()).join(", ")} failed
          </span>
        )}
      </span>
    </p>
  );
}

export default function AnalysisChecklist({ progress = [], streaming = false, compact = false }) {
  const byStep = Object.fromEntries(progress.map((p) => [p.step, p]));

  if (compact && !streaming) return <Summary steps={ANALYSIS_STEPS} byStep={byStep} />;

  return (
    <div className="space-y-8">
      {/* ⚠️ ABOVE THE LIST, NOT UNDER IT. The question "how long is this going to
          take" arrives before the first row has ticked, and an answer the visitor
          has to scroll past four pending steps to find is an answer they never
          read. It removes itself when the stream ends. */}
      <AnalysisWait streaming={streaming} />

      {ANALYSIS_TRACKS.map((track, i) => {
        // ⚠️ ACTIVE IS PER TRACK. One active step across the whole list meant
        // only ever one spinner, so while the page audit and the brand read were
        // both genuinely running, one of them looked idle.
        const active = track.steps.find((s) => byStep[s.step] && !byStep[s.step].done)?.step
          || (streaming ? track.steps.find((s) => !byStep[s.step])?.step : null);

        return (
          <section key={track.id}>
            {/* ⚠️ THE HEADING EARNS ITS PLACE ONLY WHEN THERE ARE TWO TRACKS. It
                exists to explain why the lower list can finish before the upper
                one. With the landing-page track switched off there is one list,
                and a label over a single list is a label for nothing. */}
            {ANALYSIS_TRACKS.length > 1 && (
              <h4 className="mb-2 flex items-baseline gap-2 text-xs font-semibold uppercase tracking-wide text-slate">
                {track.label}
                {/* Said once, on the second track, where the question actually
                    arises. On both it reads as a label; on neither, the reader is
                    left to work out why the bottom one finished first. */}
                {i > 0 && <span className="font-normal normal-case tracking-normal">at the same time</span>}
              </h4>
            )}
            {/* No dividers. Three rows with real breathing room read as a list on
                their own; hairlines between them were chrome for a denser list
                that no longer exists. */}
            <ul>
              {track.steps.map(({ step, label }) => (
                <Row
                  key={step}
                  label={label}
                  event={byStep[step]}
                  active={streaming && active === step}
                />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
