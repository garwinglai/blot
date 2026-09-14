"use client";

import { motion } from "motion/react";
import { CheckIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";
import AnalysisWait from "./AnalysisWait";

/**
 * What Blot is doing, while it does it.
 *
 * ⚠️ The rows are all present from frame one, greyed, rather than appearing as
 * they start. A list that grows tells the visitor nothing about how much is
 * left, so the wait feels open-ended; a list that fills in is a progress bar
 * made of sentences. Same reason the panel chrome paints before its data.
 *
 * ⚠️ A failed step stays on the list and says so. Quietly dropping the landing
 * page row when the page couldn't be opened would leave someone looking at a
 * report with a missing half and no explanation.
 */

/**
 * ⚠️ Two tracks, because the work genuinely runs on two tracks: the page audit
 * and the brand read are deliberately started at the same time (waiting for
 * the crawl would roughly double the wait), so a single flat list ticks steps
 * out of the order they're written in, reading as random.
 *
 * Serialising the work to match the picture would make the visitor wait twice
 * as long so a list could fill top to bottom. Buffering the events and
 * releasing them in order is worse — it holds a step that genuinely finished
 * in a pending state, and a slow brand read would keep the page row from ever
 * ticking.
 *
 * ⚠️ Within a track the order is real: brand runs crawl → analysis → industry
 * strictly in sequence, and competitors is last because it needs the brand
 * read to know what words to search. Only the tracks race each other, which
 * the heading says out loud.
 */
export const ANALYSIS_TRACKS = [
  {
    id: "brand",
    label: "Your brand",
    steps: [
      // ⚠️ "Reading your site" and "Reading your landing page" are different
      // work, not the same job twice: this crawls many pages to learn the
      // business, the other grades one page on whether it converts. The
      // labels say which is which — fix the label, not a tooltip.
      /**
       * ⚠️ No sub-lists: the steps alone, set large enough to read across the
       * room. A nested list of the facts each step finds would make the panel
       * a wall of grey type with nowhere for the eye to land.
       */
      { step: "crawl", label: "Reading your site to learn the business" },
      { step: "analysis", label: "Working out what you sell" },
      { step: "industry", label: "Matching you to an industry" },
      // ⚠️ A row here with the feature off would never tick: the analyze stream
      // doesn't run the search, so the step emits no event and the checklist
      // sits on a permanent spinner. See competitorResearchEnabled.js.
      ...(COMPETITOR_RESEARCH_ENABLED
        ? [{ step: "competitors", label: "Finding who else advertises here" }]
        : []),
    ],
  },
  // ⚠️ A track here with the feature off would never tick, exactly as with
  // competitors above: the analyze stream doesn't measure the page, so the step
  // emits no event and a whole labelled track sits on a permanent spinner — the
  // most visible possible place for one, since it's a heading rather than a
  // row. See landingPageEnabled.js.
  ...(LANDING_PAGE_ENABLED
    ? [{
      id: "page",
      label: "Your landing page",
      // One step, and it stays its own track rather than joining the list above.
      // It is the half that finishes out of turn, so putting it anywhere in that
      // sequence is the bug this structure exists to fix.
      //
      // ⚠️ The pre-signup read is a load-time measurement only, not a judgement
      // of the page — the full grading read happens later in the app, not in
      // front of somebody watching a checklist for output they aren't shown.
      // See readLeadPageSpeed. Fix the label, not the tooltip.
      steps: [{ step: "page", label: "Measuring how fast your page loads" }],
    }]
    : []),
];

/** Flattened, for the summary line and for callers that just want the count. */
export const ANALYSIS_STEPS = ANALYSIS_TRACKS.flatMap((t) => t.steps);

/**
 * ⚠️ One line, set big: with no sub-lists there are three or four rows on this
 * panel and nothing else, so the type is sized for a person glancing at it
 * from a metre away.
 *
 * ⚠️ A pending row is text-slate, not an opacity of it. A faded variant
 * (`text-silver/70`, `/50`) dims an already-secondary colour past the point of
 * being readable on the dark ground. The two token steps — slate for not-yet,
 * ink for now-or-done — carry the whole hierarchy.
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
          /* ⚠️ The completion is the one moment worth animating, and it earns it
             by being rare: four of these in a minute, each marking real work
             landing. Overshoot then settle reads as a thing snapping into place
             rather than fading in. `key` on the check means it plays when the
             tick arrives, not on every re-render of a done row. */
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
      {/* ⚠️ Above the list, not under it: the question "how long is this going
          to take" arrives before the first row has ticked, and an answer the
          visitor has to scroll past four pending steps to find is an answer
          they never read. It removes itself when the stream ends. */}
      <AnalysisWait streaming={streaming} />

      {ANALYSIS_TRACKS.map((track, i) => {
        // ⚠️ Active is per track: one active step across the whole list would
        // mean only ever one spinner, so while the page audit and the brand
        // read are both genuinely running, one of them would look idle.
        const active = track.steps.find((s) => byStep[s.step] && !byStep[s.step].done)?.step
          || (streaming ? track.steps.find((s) => !byStep[s.step])?.step : null);

        return (
          <section key={track.id}>
            {/* ⚠️ The heading earns its place only when there are two tracks: it
                exists to explain why the lower list can finish before the upper
                one. With the landing-page track off there's one list, and a
                label over a single list is a label for nothing. */}
            {ANALYSIS_TRACKS.length > 1 && (
              <h4 className="mb-2 flex items-baseline gap-2 text-xs font-semibold uppercase tracking-wide text-slate">
                {track.label}
                {/* Said once, on the second track, where the question actually
                    arises. On both it reads as a label; on neither, the reader is
                    left to work out why the bottom one finished first. */}
                {i > 0 && <span className="font-normal normal-case tracking-normal">at the same time</span>}
              </h4>
            )}
            {/* No dividers: three rows with real breathing room read as a list
                on their own, and hairlines between them would just be chrome. */}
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
