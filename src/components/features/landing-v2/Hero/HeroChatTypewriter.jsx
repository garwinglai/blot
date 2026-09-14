"use client";

import { useEffect, useReducer } from "react";
import usePrefersReducedMotion from "../usePrefersReducedMotion";
import {
  HERO_CHAT_PHRASES,
  HERO_CHAT_PREFIX,
} from "./heroChatContent";

// Milliseconds. Typing is deliberately uneven — a fixed interval reads as a
// progress bar rather than as someone at a keyboard — so a mention's characters
// go in slower than plain prose, as though the person is watching the picker
// filter under their hands.
const TYPE_MS = 42;
const TYPE_MENTION_MS = 62;
const DELETE_MS = 18;
// After the last character lands, before anything is removed. This is the only
// window in which the sentence can actually be READ, so it is long relative to
// everything else here.
const HOLD_MS = 1900;
const NEXT_MS = 320;

const flatten = (segs) => segs.map((s) => s.t).join("");

/**
 * Which segment character `n` of a phrase falls in. Everything the render
 * needs is derived from that one integer, which keeps the state machine to
 * three phases instead of a tree of them.
 */
function segmentAt(segments, n) {
  let seen = 0;
  for (const seg of segments) {
    seen += seg.t.length;
    if (n <= seen) return seg;
  }
  return null;
}


/**
 * ⚠️ Reduced motion turns the animation off entirely, since typing runs in a
 * JS effect rather than CSS, so there's no browser-level fallback to lean on.
 *
 * Off means the first phrase, complete, with no caret: the card still shows
 * what you would ask Blot, it just does not move while you read it. Index 0 is
 * deliberately a question (see heroChatContent), so the one line a reader with
 * motion off ever sees is the one that names their problem.
 *
 * The hook itself lives in ../usePrefersReducedMotion, shared with the
 * showcase's auto-rotation, so there's one copy of the media query.
 */

const initial = { phrase: 0, n: 0, phase: "typing" };

function reducer(state, action) {
  switch (action.type) {
    case "TICK": {
      const segments = HERO_CHAT_PHRASES[state.phrase];
      const full = flatten(segments).length;

      if (state.phase === "typing") {
        if (state.n < full) return { ...state, n: state.n + 1 };
        return { ...state, phase: "holding" };
      }
      if (state.phase === "holding") return { ...state, phase: "deleting" };
      if (state.phase === "deleting") {
        if (state.n > 0) return { ...state, n: state.n - 1 };
        return {
          phrase: (state.phrase + 1) % HERO_CHAT_PHRASES.length,
          n: 0,
          phase: "typing",
        };
      }
      return state;
    }
    default:
      return state;
  }
}

/**
 * The hero's chat card types a sentence, colouring a mention into a chip once
 * its characters land, then deletes and does it again.
 *
 * A typewriter says "you are about to ask one", and the card underneath it is
 * a real button that opens signup, so that reading matches what a click does.
 *
 * ⚠️ The prefix is never deleted. Only the ask after "Hey Blot," is retyped,
 * which halves the cycle and reads as a conversation already in progress.
 *
 * One timer, rescheduled: each tick sets the next timeout from the phase it
 * just entered, so the delay can vary per phase without a second effect
 * racing the first.
 */
export default function HeroChatTypewriter() {
  const reduced = usePrefersReducedMotion();
  const [state, dispatch] = useReducer(reducer, initial);
  const segments = HERO_CHAT_PHRASES[state.phrase];
  const seg = segmentAt(segments, state.n);

  useEffect(() => {
    if (reduced) return undefined;

    let delay;
    if (state.phase === "holding") delay = HOLD_MS;
    else if (state.phase === "deleting") delay = state.n === 0 ? NEXT_MS : DELETE_MS;
    else delay = seg?.kind ? TYPE_MENTION_MS : TYPE_MS;

    const id = setTimeout(() => dispatch({ type: "TICK" }), delay);
    return () => clearTimeout(id);
  }, [reduced, state.phase, state.n, state.phrase, seg]);

  // Render the typed prefix of each segment, colouring a mention once its own
  // characters are all in. With motion reduced every segment is already
  // complete, so this same code draws the static version.
  const drawn = reduced ? HERO_CHAT_PHRASES[0] : segments;
  let remaining = reduced ? flatten(drawn).length : state.n;
  const parts = drawn.map((s, i) => {
    const take = Math.max(0, Math.min(s.t.length, remaining));
    remaining -= s.t.length;
    if (take === 0) return null;
    const complete = take === s.t.length;
    const cls = s.kind
      ? `${s.kind === "product" ? "text-plum" : "text-grape"} font-medium ${
          complete ? "rounded bg-cream/10 px-1" : ""
        }`
      : "";
    return (
      <span key={i} className={cls}>
        {s.t.slice(0, take)}
      </span>
    );
  });

  return (
    // ⚠️ min-h of two rows, not one, with the text centred in it. Two rows is
    // the tallest any phrase gets, so without this floor the coal card would
    // grow and shrink on almost every phrase and the fold would shift under it.
    //
    // Centring makes the floor invisible: a one-line phrase sits on the card's
    // optical middle instead of against the ceiling of a two-line box, and the
    // reserved row reads as padding rather than emptiness.
    <div className="flex min-h-[3.25rem] items-center md:min-h-[1.75rem]">
      <p className="text-[14px] leading-relaxed text-cream/90 md:text-[15px]">
        <span className="text-cream/45">{HERO_CHAT_PREFIX}</span>
        {parts}
        {/* Steady, not blinking. A blinking caret next to text that is already
            moving is two rhythms competing, and the eye goes to the faster one.
            Gone entirely when motion is reduced: a caret on a sentence that will
            never change is a promise the card is not keeping. */}
        {!reduced && (
          <span className="ml-0.5 inline-block h-[1.05em] w-[2px] translate-y-[0.2em] bg-cream/70" />
        )}
      </p>
    </div>
  );
}
