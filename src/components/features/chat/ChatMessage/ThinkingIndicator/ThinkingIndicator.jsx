"use client";

import { useState, useEffect, useRef } from "react";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { BlotMascot } from "@/components/ui/Icons";
import { ALL_PHRASES, PLAN_PHRASES, pickFromPool } from "@/lib/ai/shared/thinkingPhrases";
import PipelineProgress from "./PipelineProgress";
import useStepTimings from "./useStepTimings";
import useThinkingTrail, { trailAsSteps } from "./useThinkingTrail";

const CYCLE_INTERVAL_MS = 3000;

/**
 * How long this turn has been going, as m:ss.
 *
 * ## ⚠️ A WAIT WITH NO CLOCK READS AS A HANG
 *
 * Measured 2026-09-11 across ten days of real turns: the median is 42s, 42 of 101
 * ran over a minute, and the worst ran 488s. None of that was visible. The phrase
 * above changes every three seconds whether or not anything is happening, so it
 * says "alive" but never "how long" — which is the one question somebody asks
 * before they reload the page and lose the turn.
 *
 * ⚠️ SECONDS ONLY UNTIL A MINUTE, then m:ss. "0:07" on a turn that takes seven
 * seconds is a stopwatch put on an answer that arrived promptly; "7s" is a
 * duration. The number is quiet and monospaced so it changes without dragging the
 * eye off the label, which is the part worth reading.
 */
function elapsedLabel(ms) {
  const total = Math.floor(ms / 1000);
  if (total < 60) return `${total}s`;
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/**
 * ⚠️ NOT FROM ZERO. A counter that starts at "0s" on every turn puts a stopwatch
 * on answers that arrive promptly, which makes a fast product look like it is
 * being timed. Most turns are done before this, so most turns never show one; it
 * appears exactly when somebody starts wondering whether anything is happening.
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
 * ⚠️ IT NO LONGER SHOWS THE REASONING ITSELF. There used to be an expandable
 * gray box streaming the model's raw thinking above every reply. It was Blot's
 * working-out rather than its answer: half-formed sentences naming internal
 * tools ("let me call map_pixel_events"), which reads as plumbing, not thought.
 * The reasoning still happens and still shapes the answer — it just stays on the
 * server now, and never crosses the wire (see chatStreamUnified's
 * reasoning-delta branch). This line is the whole status read.
 *
 * @param {string} step - Current thinking label (e.g. "Generating image...")
 * @param {boolean} cycling - When true, rotate through quirky phrases (main chat only)
 */
function PipelineStepsBlock({ pipelineSteps }) {
  const timings = useStepTimings(pipelineSteps);
  // The step list IS the progress read — no "Step X of Y" counter on top of it.
  return <PipelineProgress pipelineSteps={pipelineSteps} timings={timings} />;
}

export default function ThinkingIndicator({
  step,
  cycling = false,
  pipelineSteps,
}) {
  const [cycledPhrase, setCycledPhrase] = useState(null);
  const cycleTimerRef = useRef(null);
  const elapsed = useElapsed();
  const trail = useThinkingTrail(step);
  /**
   * Whether the list is showing. Open by default; the owner's click wins.
   *
   * ⚠️ OPEN, AND THIS REVERSES THE FIRST VERSION — OWNER'S CALL 2026-09-11. It
   * shipped closed on the reasoning that the list was a receipt nobody had asked
   * for, and that opening it by default would put a growing block of plumbing
   * above every reply, which is what got the streamed-reasoning box removed.
   *
   * The second half of that does not hold here. The grey box was the MODEL's
   * words, half-formed and naming internal tools. These rows are written by us,
   * one short line each, and they are the answer to the only question somebody
   * watching a spinner has. A list only exists once a turn has been through two
   * things, which is already the turns long enough to wonder about.
   *
   * ⚠️ null MEANS UNTOUCHED, AND THE DISTINCTION IS THE WHOLE BEHAVIOUR. A plain
   * boolean cannot tell "still on the default" from "collapsed on purpose", so
   * the next step arriving would re-open a list the owner had just shut. Their
   * choice holds for the rest of the turn.
   *
   * ⚠️ NOT REMEMBERED BETWEEN TURNS, because the indicator unmounts with the
   * answer. Same clock as the trail and the elapsed timer.
   */
  const [collapsedByUser, setCollapsedByUser] = useState(null);
  const open = collapsedByUser === null ? true : !collapsedByUser;

  const hasPipeline = pipelineSteps?.length > 0;
  /**
   * ⚠️ A CARET ON A LIST OF ONE IS A DOOR TO THE ROOM YOU ARE STANDING IN. Until
   * a turn has actually been through two things, the header already says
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
   * ⚠️ A REAL LABEL OUTRANKS THE FILLER, AND IT USED TO BE THE OTHER WAY ROUND.
   * `cycledPhrase` was read FIRST, so every honest status the server sent —
   * "Pulling performance data…", and now the beat line — was on screen for three
   * seconds before a random phrase painted over it. The pool exists to make a
   * blank wait bearable, which is a job only worth doing when the wait really is
   * blank. Now that the resting status covers the gaps between tools (see
   * beatStatusLabel), that is rare.
   */
  const displayPhrase = hasPipeline
    ? step || "Building your plan"
    : step || cycledPhrase || "Pondering...";

  const { steps: trailSteps, timings: trailTimings } = trailAsSteps(trail);

  /**
   * The header, identical whether or not it can be opened.
   *
   * ⚠️ THE CHEVRON'S SPACE IS ALWAYS THERE, EVEN WITH NOTHING TO OPEN. A turn
   * earns its second step partway through, so a chevron that appeared at that
   * moment would drag the clock sideways while somebody was reading it. Reserving
   * the box costs 12px of empty gutter at the edge and buys a row that never
   * jumps.
   */
  const header = (
    <>
      <BlotMascot className="w-3.5 h-3.5 shrink-0" />
      <span className="brand-sweep-text truncate font-semibold text-xs">{displayPhrase}</span>
      {/* ⚠️ PUSHED TO THE FAR EDGE, NOT TRAILING THE LABEL. On a full-width row a
          clock tucked against the text reads as part of the sentence, and it
          moves every time the label's length changes. Pinned right it is a gauge:
          one place to look. Tabular figures so a ticking number never reflows the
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
       * ⚠️ PLUM, BECAUSE IT IS THE ONE BRAND TOKEN THAT FLIPS WITH THE THEME. It
       * is deepened in light (#6F529B) so it reads on the sand ground, and
       * brightened in dark (#9d7fd4) so it reads on coal — so a single
       * `border-plum/20` is correct in both without a dark: variant. Any accent
       * that did NOT flip would be the same ink on two opposite grounds.
       *
       * ⚠️ AND A WHISPER OF FILL, NOT A SURFACE. `bg-raised` is for things that
       * float above the page — popovers, dropdowns, modals. This is inline in the
       * transcript, so it sits ON the chat ground and is only grouped by its
       * edge. A 5% plum wash is enough to bind the header to the list under it.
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

        {/* ⚠️ THE ROWS CARRY THE CHEVRON'S GUTTER TOO, OR THE TIMES SIT ON TWO
            EDGES. The header ends with a 12px chevron box and an 8px gap, so its
            clock stops 20px short of the box's inner edge while every row below
            runs all the way to it — and the numbers, which are the one column
            somebody scans down, staircase. Matching the gutter here puts every
            time on one right edge. It is unconditional because the gutter is:
            the chevron's space is reserved whether or not there is anything to
            open. */}
        {hasPipeline && (
          <div className={TRAILING_GUTTER}>
            <PipelineStepsBlock pipelineSteps={pipelineSteps} />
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
