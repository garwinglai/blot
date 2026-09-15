"use client";

import { useState, useEffect, useRef } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { BlotMascot } from "@/components/ui/Icons";
import { ALL_PHRASES, PLAN_PHRASES, pickFromPool } from "@/lib/ai/shared/thinkingPhrases";
import PipelineProgress from "./PipelineProgress";
import useStepTimings from "./useStepTimings";
import useThinkingTrail, { trailAsSteps, stepsBefore } from "./useThinkingTrail";

const CYCLE_INTERVAL_MS = 3000;

/**
 * How long this turn has been going, as m:ss.
 *
 * A turn can run several minutes with nothing else on screen changing, so this
 * is the one thing that answers "is this still working" before someone reloads
 * and loses the turn.
 *
 * ⚠️ Seconds only until a minute, then m:ss. "0:07" on a turn that takes seven
 * seconds reads as a stopwatch on an answer that arrived promptly; "7s" reads
 * as a duration. Monospaced so it updates without dragging the eye off the
 * label.
 */
function elapsedLabel(ms) {
  const total = Math.floor(ms / 1000);
  if (total < 60) return `${total}s`;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * ⚠️ Not from zero. A counter starting at "0s" on every turn puts a stopwatch on
 * answers that arrive promptly, making a fast product look timed. It appears
 * only once someone might start wondering whether anything is happening.
 */
const SHOW_CLOCK_AFTER_MS = 5000;

function useElapsed() {
  const [ms, setMs] = useState(0);
  useEffect(() => {
    const startedAt = Date.now();
    const id = setInterval(() => setMs(Date.now() - startedAt), 1000);
    return () => clearInterval(id);
  }, []);
  return ms;
}

/**
 * ThinkingIndicator — shows cycling quirky phrases while AI is thinking.
 *
 * ⚠️ Does not show the model's reasoning. That stays on the server and never
 * crosses the wire (see chatStreamUnified's reasoning-delta branch) — it still
 * happens and still shapes the answer, but half-formed sentences naming
 * internal tools read as plumbing, not thought. This line is the whole status
 * read.
 *
 * @param {string} step - Current thinking label (e.g. "Generating image...")
 * @param {boolean} cycling - When true, rotate through quirky phrases (main chat only)
 */
function PipelineStepsBlock({ pipelineSteps, before = [] }) {
  const timings = useStepTimings(pipelineSteps);
  // The step list IS the progress read — no "Step X of Y" counter on top of it.
  // What the turn did before this list sits above it, with its own times.
  const { steps: earlier, timings: earlierTimings } = trailAsSteps(before);
  const shifted = Object.fromEntries(Object.entries(timings).map(([i, t]) => [Number(i) + earlier.length, t]));
  return <PipelineProgress pipelineSteps={[...earlier, ...pipelineSteps]} timings={{ ...earlierTimings, ...shifted }} />;
}

/**
 * The first thing the server says on every turn. Shown from the moment the message is
 * sent, because the wait for the server's first word is part of reading it, and a
 * header that shows nothing real for those seconds leaves them out of every time below.
 */
const FIRST_STEP = "Reading your message...";

export default function ThinkingIndicator({
  step,
  cycling = false,
  pipelineSteps,
}) {
  const [cycledPhrase, setCycledPhrase] = useState(null);
  const cycleTimerRef = useRef(null);
  const elapsed = useElapsed();
  const trail = useThinkingTrail(step, { initial: cycling && !step ? FIRST_STEP : null });
  /** Whether the server has said anything yet this turn. Until it has, the header says the step it will say first. */
  const [heardFromServer, setHeardFromServer] = useState(Boolean(step));
  useEffect(() => { if (step) setHeardFromServer(true); }, [step]);
  /**
   * The header's label when the current checklist started, so the steps before it stay
   * put when a new label arrives while the finished list is still up.
   */
  const [runLabel, setRunLabel] = useState(null);
  const lastRunId = useRef(undefined);
  const runId = pipelineSteps?.[0]?.runId ?? null;
  const listed = pipelineSteps?.length > 0;
  useEffect(() => {
    if (!listed || lastRunId.current === runId) return;
    lastRunId.current = runId;
    setRunLabel(step);
  }, [listed, runId, step]);
  /**
   * Whether the list is showing. Open by default; the owner's click wins for
   * the rest of the turn.
   *
   * ⚠️ null means untouched, not false. A plain boolean can't tell "still on
   * the default" from "collapsed on purpose", so the next step arriving would
   * re-open a list the owner just shut.
   *
   * Not remembered between turns — the indicator unmounts with the answer,
   * same clock as the trail and the elapsed timer.
   */
  const [collapsedByUser, setCollapsedByUser] = useState(null);
  const open = collapsedByUser === null ? true : !collapsedByUser;

  const hasPipeline = pipelineSteps?.length > 0;
  /**
   * ⚠️ A caret on a list of one is a door to the room you're already standing
   * in — until a turn has been through two things, the header already says
   * everything the list would.
   */
  const canExpand = !hasPipeline && trail.length > 1;

  // Pick phrase pool: plan-specific when generating a campaign plan, general otherwise
  const isPlanStep = step && /plan|campaign plan|campaign strategy/i.test(step);
  const phrasePool = isPlanStep ? PLAN_PHRASES : ALL_PHRASES;

  // Cycle through phrases every 3s when active. `pickFromPool` draws without
  // replacement, so a long wait walks the whole pool before any phrase comes back
  // around — the thing that makes the wait feel like progress instead of a loop.
  useEffect(() => {
    if (!cycling) {
      clearInterval(cycleTimerRef.current);
      setCycledPhrase(null);
      return;
    }
    cycleTimerRef.current = setInterval(() => {
      setCycledPhrase(pickFromPool(phrasePool));
    }, CYCLE_INTERVAL_MS);
    return () => clearInterval(cycleTimerRef.current);
  }, [cycling, phrasePool]);

  // Reset cycle timer when step changes from backend
  useEffect(() => {
    if (step && cycling) {
      setCycledPhrase(null);
      clearInterval(cycleTimerRef.current);
      cycleTimerRef.current = setInterval(() => {
        setCycledPhrase(pickFromPool(phrasePool));
      }, CYCLE_INTERVAL_MS);
    }
  }, [step]); // eslint-disable-line react-hooks/exhaustive-deps

  // While the build checklist is up, the list carries the status — so hold a
  // calm, static header instead of the randomly-cycling phrase (two competing
  // "working…" signals read as noise). Cycling stays for normal thinking turns.
  /**
   * ⚠️ A real label outranks the filler. The pool exists to make a blank wait
   * bearable, which only matters when the wait really is blank — the resting
   * status (see beatStatusLabel) covers most of the gaps between tools now.
   */
  const displayPhrase = hasPipeline
    ? step || "Building your plan"
    : step || (cycling && !heardFromServer ? FIRST_STEP : cycledPhrase) || "Pondering...";

  const { steps: trailSteps, timings: trailTimings } = trailAsSteps(trail);

  /**
   * The header, identical whether or not it can be opened.
   *
   * ⚠️ The chevron's space is always there, even with nothing to open. A turn
   * earns its second step partway through, so a chevron that appeared at that
   * moment would drag the clock sideways while somebody was reading it.
   * Reserving the box costs 12px of empty gutter and buys a row that never
   * jumps.
   */
  const header = (
    <>
      <BlotMascot className="w-3.5 h-3.5 shrink-0" />
      <span className="brand-sweep-text truncate font-semibold text-xs">{displayPhrase}</span>
      {/* ⚠️ Pushed to the far edge, not trailing the label. On a full-width row a
          clock tucked against the text reads as part of the sentence, and moves
          every time the label's length changes. Pinned right it is a gauge: one
          place to look. Tabular figures so a ticking number never reflows the
          row. */}
      <span className="ml-auto shrink-0 text-[11px] tabular-nums text-slate/60">
        {elapsed >= SHOW_CLOCK_AFTER_MS ? elapsedLabel(elapsed) : ""}
      </span>
      {/* Last on the row, past the clock: the control that opens the list sits at
          the end of the thing it belongs to, and the two quiet elements keep the
          right edge together. */}
      <span className="flex h-3 w-3 shrink-0 items-center justify-center">
        {canExpand && (
          <ChevronDownIcon
            aria-hidden="true"
            className={`h-3 w-3 text-slate/60 transition-transform duration-200 ${
              open ? "rotate-180" : ""
            }`}
          />
        )}
      </span>
    </>
  );

  const HEADER_ROW = "flex w-full items-center gap-2 text-left";
  /**
   * The chevron's gutter at the end of the header: `w-3` (12px) plus the row's
   * `gap-2` (8px). The lists below carry it as padding so every time on screen
   * shares one right edge. Tied to those two classes — change either and this
   * moves with it.
   */
  const TRAILING_GUTTER = "pr-5";

  return (
    <div className="py-3">
      {/**
       * ⚠️ Plum, because it's the one brand token that flips with the theme. It
       * is deepened in light (#6F529B) so it reads on the sand ground, and
       * brightened in dark (#9d7fd4) so it reads on coal — so a single
       * `border-plum/20` is correct in both without a dark: variant. An accent
       * that did NOT flip would be the same ink on two opposite grounds.
       *
       * ⚠️ A whisper of fill, not a surface. `bg-raised` is for things that
       * float above the page — popovers, dropdowns, modals. This is inline in
       * the transcript, so it sits ON the chat ground and is only grouped by
       * its edge. A 5% plum wash is enough to bind the header to the list
       * under it.
       */}
      <div className="rounded-xl border border-plum/20 bg-plum/5 px-3 py-2.5">
        {/* The whole row is the control, so the target is the width of the chat
            rather than a 12px chevron. */}
        {canExpand ? (
          <button
            type="button"
            onClick={() => setCollapsedByUser(open)}
            aria-expanded={open}
            className={HEADER_ROW}
          >
            {header}
          </button>
        ) : (
          <div className={HEADER_ROW}>{header}</div>
        )}

        {/* ⚠️ The rows carry the chevron's gutter too, or the times sit on two
            edges. The header ends with a 12px chevron box and an 8px gap, so its
            clock stops 20px short of the box's inner edge while every row below
            runs all the way to it — and the numbers, which are the one column
            somebody scans down, staircase. Matching the gutter here puts every
            time on one right edge. It is unconditional because the gutter is:
            the chevron's space is reserved whether or not there is anything to
            open. */}
        {hasPipeline && (
          <div className={TRAILING_GUTTER}>
            <PipelineStepsBlock pipelineSteps={pipelineSteps} before={stepsBefore(trail, runLabel)} />
          </div>
        )}
        {/* The same rows the build checklist draws, over this turn's own history.
            Only ever one list on screen: a build turn has its own and does not
            get this one. The rule is what separates the receipt from the header
            it belongs to. No top padding on the rule: PipelineProgress carries its
            own leading margin, and stacking both floats the line away from the
            rows it opens. */}
        {canExpand && open && (
          <div className="mt-2 border-t border-plum/15">
            {/* Same gutter as the build list above, for the same reason: one
                right edge down the whole block. The rule spans the full width,
                because it separates the header from the list rather than lining
                up with the times. */}
            <div className={TRAILING_GUTTER}>
              <PipelineProgress pipelineSteps={trailSteps} timings={trailTimings} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
