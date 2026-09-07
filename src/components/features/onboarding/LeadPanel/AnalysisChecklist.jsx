"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { CheckIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";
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
       * ⚠️ `expects` IS THE SHAPE OF THE SUB-LIST BEFORE IT HAS ANY VALUES, and
       * only steps whose facts reliably arrive get one. A declared line that a
       * real run never fills sits grey under a ticked row and reads as a broken
       * step, so anything occasional (fonts, voice examples) is left to append
       * itself when it turns up rather than being promised in advance.
       */
      {
        step: "crawl",
        label: "Reading your site to learn the business",
        expects: [
          { key: "home", text: "Reading the homepage" },
          { key: "colors", text: "Picking up brand colours" },
          { key: "images", text: "Counting images" },
          { key: "more", text: "Reading the rest" },
        ],
      },
      {
        step: "analysis",
        label: "Working out what you sell",
        expects: [
          { key: "name", text: "Naming the business" },
          { key: "props", text: "Finding value props" },
          { key: "audience", text: "Describing the buyer" },
        ],
      },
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
    //
    // ⚠️ "GRADING" WAS A PROMISE THIS STEP STOPPED KEEPING. The pre-signup read
    // is a load-time measurement now, not a judgement of the page — the full
    // read moved into the app, where it is not made in front of somebody
    // watching a checklist for output they are not shown. See readLeadPageSpeed.
    // Fix the label, not the tooltip.
    steps: [{
      step: "page",
      label: "Measuring how fast your page loads",
      expects: [{ key: "lcp", text: "Asking Google for a load time" }],
    }],
  },
];

/** Flattened, for the summary line and for callers that just want the count. */
export const ANALYSIS_STEPS = ANALYSIS_TRACKS.flatMap((t) => t.steps);

/**
 * What Blot found under this step, as it finds it.
 *
 * ⚠️ THE POINT IS THAT THE FACTS ARE REAL. The crawl alone runs 30 to 45 seconds
 * behind a single spinning row, which a visitor cannot tell from a hang — and the
 * cure for that is not a livelier spinner, it is telling them what is being
 * learned about their own site while it is being learned. Every line here comes
 * off the actual read: pages fetched, images seen, their business name, their
 * value props. A decorative one would undo the whole thing, because this reader
 * checks.
 *
 * ⚠️ EACH ARRIVAL IS ANIMATED, THE LIST IS NOT. A container that re-animates its
 * children on every update makes four settled lines twitch each time a fifth
 * lands. `initial` on a keyed child animates it once, when it appears.
 */
/**
 * A number that climbs to its value rather than appearing at it.
 *
 * ⚠️ THE ENDPOINT IS ALWAYS THE TRUE ONE, AND THE CLIMB IS WHY THE ROW LOOKS
 * ALIVE. Two different things drive it and both are real: the page counter gets
 * genuinely separate events as each fetch lands (1, then 2, then 3), and a
 * one-shot number like "758 images" animates from where the row already was. In
 * neither case does the final figure come from anywhere but the read.
 *
 * ⚠️ requestAnimationFrame RATHER THAN A MOTION VALUE. motion can animate a
 * number into a rendered string, but it costs a MotionValue subscription per row
 * for something eight lines of arithmetic do — and this has to run inside a list
 * that is re-rendering on every stream event.
 *
 * ⚠️ IT RESPECTS reduced-motion, WHICH FOR A COUNTER MEANS SHOWING THE ANSWER.
 * Somebody who has asked their machine to stop moving things does not want a
 * number spinning at them; they want to know how many pages were read.
 */
function Count({ value }) {
  const [shown, setShown] = useState(value);
  const fromRef = useRef(value);

  useEffect(() => {
    const from = fromRef.current;
    if (from === value) return;
    const reduced = typeof window !== "undefined"
      && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      fromRef.current = value;
      setShown(value);
      return;
    }
    const started = performance.now();
    let raf;
    const tick = (now) => {
      const t = Math.min(1, (now - started) / 550);
      // Ease out cubic: fast at the start, settling rather than stopping dead.
      setShown(Math.round(from + (value - from) * (1 - (1 - t) ** 3)));
      if (t < 1) raf = requestAnimationFrame(tick);
      else fromRef.current = value;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]);

  return <span className="tabular-nums">{shown.toLocaleString()}</span>;
}

/**
 * What Blot found under this step, as it finds it.
 *
 * ⚠️ THE POINT IS THAT THE FACTS ARE REAL. The crawl alone runs 30 to 45 seconds
 * behind a single spinning row, which a visitor cannot tell from a hang — and the
 * cure for that is not a livelier spinner, it is telling them what is being
 * learned about their own site while it is being learned. Every line here comes
 * off the actual read: pages fetched, images seen, their business name, their
 * value props. A decorative one would undo the whole thing, because this reader
 * checks.
 *
 * ⚠️ THE EXPECTED LINES ARE DRAWN BEFORE THEY HAVE VALUES, greyed, exactly as
 * the top-level rows are. A sub-list that only grows tells the visitor nothing
 * about what is still coming, so the first twenty seconds of the crawl read as
 * "three facts and then it stopped". Showing the shape first turns each arrival
 * into something they were already waiting for.
 *
 * ⚠️ AND AN UNFILLED LINE IS DROPPED THE MOMENT THE STEP IS DONE. A permanently
 * grey "Counting images" under a finished, ticked row reads as a failure. While
 * the row is running it is a promise; once the row is done it would be a lie.
 *
 * ⚠️ EACH ARRIVAL IS ANIMATED, THE LIST IS NOT. A container that re-animates its
 * children on every update makes four settled lines twitch each time a fifth
 * lands. `initial` on a keyed child animates it once, when it appears.
 */
function Facts({ items = [], expects = [], done }) {
  const byKey = new Map(items.map((f) => [f.key, f]));
  // Expected order first so lines do not reshuffle as they fill, then anything
  // the read reported that this list did not think to ask for.
  const keys = [
    ...expects.map((e) => e.key).filter((k) => !done || byKey.has(k)),
    ...items.map((f) => f.key).filter((k) => !expects.some((e) => e.key === k)),
  ];
  if (!keys.length) return null;

  return (
    <ul className="mt-1 space-y-0.5">
      <AnimatePresence initial={false}>
        {keys.map((key) => {
          const fact = byKey.get(key);
          const pending = expects.find((e) => e.key === key);
          return (
            <motion.li
              key={key}
              initial={{ opacity: 0, y: -3 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: [0.25, 0.1, 0.25, 1] }}
              className={`flex items-baseline gap-1.5 text-xs ${fact ? "text-slate" : "text-silver/70"}`}
            >
              <span aria-hidden="true" className={fact ? "text-sage" : "text-silver/50"}>
                {fact ? "+" : "·"}
              </span>
              <span className="min-w-0">
                {fact
                  ? <>{typeof fact.count === "number" && <><Count value={fact.count} /> </>}{fact.text}</>
                  : pending?.text}
              </span>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

function Row({ label, expects, event, active }) {
  const done = event?.done;
  const failed = event?.failed;

  return (
    <li className="flex items-start gap-3 py-2">
      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center">
        {failed ? (
          <ExclamationTriangleIcon className="h-4 w-4 text-apricot" />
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
            <CheckIcon className="h-4 w-4 text-sage" />
          </motion.span>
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
        <Facts items={event?.facts} expects={expects} done={done} />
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
            <h4 className="mb-0.5 flex items-baseline gap-2 text-[11px] font-semibold uppercase tracking-wide text-slate">
              {track.label}
              {/* Said once, on the second track, where the question actually
                  arises. On both it reads as a label; on neither, the reader is
                  left to work out why the bottom one finished first. */}
              {i > 0 && <span className="font-normal normal-case tracking-normal">at the same time</span>}
            </h4>
            <ul className="divide-y divide-silver/15">
              {track.steps.map(({ step, label, expects }) => (
                <Row
                  key={step}
                  label={label}
                  expects={expects}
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
