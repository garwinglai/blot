"use client";

import { CheckIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";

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
  {
    id: "page",
    label: "Your landing page",
    // One step, and it stays its own track rather than joining the list above.
    // It is the half that finishes out of turn, so putting it anywhere in that
    // sequence is the bug this structure exists to fix.
    steps: [{ step: "page", label: "Grading the page your ads will point at" }],
  },
];

/** Flattened, for the summary line and for callers that just want the count. */
export const ANALYSIS_STEPS = ANALYSIS_TRACKS.flatMap((t) => t.steps);

function Row({ label, event, active }) {
  const done = event?.done;
  const failed = event?.failed;

  return (
    <li className="flex items-start gap-3 py-2">
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
        {failed ? (
          <ExclamationTriangleIcon className="h-4 w-4 text-apricot" />
        ) : done ? (
          <CheckIcon className="h-4 w-4 text-sage" />
        ) : active ? (
          <span className="h-3 w-3 animate-spin rounded-full border-2 border-slate/40 border-t-transparent" />
        ) : (
          <span className="h-1.5 w-1.5 rounded-full bg-silver/60" />
        )}
      </span>
      <span className="min-w-0">
        <span className={`block text-sm ${done || active ? "text-ink" : "text-slate"}`}>{label}</span>
        {event?.status && event.status !== label && (
          <span className={`block text-xs ${failed ? "text-apricot" : "text-slate"}`}>{event.status}</span>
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
    <p className="flex items-center gap-2 text-xs text-slate">
      <CheckIcon className="h-3.5 w-3.5 shrink-0 text-sage" />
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
    <div className="space-y-4">
      {ANALYSIS_TRACKS.map((track, i) => {
        // ⚠️ ACTIVE IS PER TRACK. One active step across the whole list meant
        // only ever one spinner, so while the page audit and the brand read were
        // both genuinely running, one of them looked idle.
        const active = track.steps.find((s) => byStep[s.step] && !byStep[s.step].done)?.step
          || (streaming ? track.steps.find((s) => !byStep[s.step])?.step : null);

        return (
          <section key={track.id}>
            <h4 className="mb-0.5 flex items-baseline gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate">
              {track.label}
              {/* Said once, on the second track, where the question actually
                  arises. On both it reads as a label; on neither, the reader is
                  left to work out why the bottom one finished first. */}
              {i > 0 && <span className="font-normal normal-case tracking-normal">at the same time</span>}
            </h4>
            <ul className="divide-y divide-silver/15">
              {track.steps.map(({ step, label }) => (
                <Row key={step} label={label} event={byStep[step]} active={streaming && active === step} />
              ))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
