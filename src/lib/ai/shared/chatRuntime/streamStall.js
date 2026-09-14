/**
 * How long a chat turn's model stream may go quiet before it counts as dead.
 *
 * Nothing else bounds it. A provider stream that stops sending without closing leaves the
 * turn waiting on a part that never comes: no `done`, no saved reply, and an owner watching
 * a cursor. The limit depends on what the stream is in the middle of, because the quiet
 * stretches of a healthy turn are all in known places.
 *
 * - Inside a text block the model is writing, and tokens arrive a fraction of a second
 *   apart. Thinking only happens between blocks, so a minute of nothing here is a dead stream.
 * - Between blocks the model may be thinking, and Opus streams no thinking text, so a long
 *   think is silent. Five minutes is the whole production turn (maxDuration 300), so no
 *   silence that long belongs to a turn that could have finished.
 * - While a tool runs, the stream waits on the tool, and image generation or a build takes
 *   minutes. Ten minutes is past anything a tool can do inside a production turn.
 */

export const STALL_LIMITS_MS = Object.freeze({
  insideText: 60_000,
  betweenBlocks: 300_000,
  toolRunning: 600_000,
});

const STALLED = Symbol("stalled");

/** Follows the stream parts to know which limit applies to the silence after the last one. */
export function createStallWatch(limits = STALL_LIMITS_MS) {
  const runningTools = new Set();
  let insideText = false;
  let lastPart = null;

  return {
    see(part) {
      lastPart = part?.type || null;
      if (part?.type === "text-start" || part?.type === "text-delta") insideText = true;
      else if (part?.type !== "raw") insideText = false;
      if (part?.type === "tool-call") runningTools.add(part.toolCallId);
      if ((part?.type === "tool-result" && !part.preliminary) || part?.type === "tool-error") {
        runningTools.delete(part.toolCallId);
      }
    },
    limitMs() {
      if (runningTools.size > 0) return limits.toolRunning;
      return insideText ? limits.insideText : limits.betweenBlocks;
    },
    /** What the stream was doing when it went quiet, for the log. */
    state() {
      return { lastPart, insideText, toolsRunning: runningTools.size };
    },
  };
}

/**
 * The iterator's next part, or `{ stalled: true }` once `limitMs` passes without one.
 * The pending read is left behind, not awaited: a dead stream may never answer it.
 */
export async function nextOrStall(iterator, limitMs) {
  const pending = iterator.next();
  let timer;
  const quiet = new Promise((resolve) => { timer = setTimeout(resolve, limitMs, STALLED); });
  try {
    const winner = await Promise.race([pending, quiet]);
    if (winner !== STALLED) return winner;
    pending.catch(() => {});
    return { stalled: true };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Yields the stream's parts until it ends or stalls. On a stall it calls `onStall` and ends,
 * so the caller's loop finishes the turn with what it already has.
 */
export async function* untilStalled(stream, onStall, limits = STALL_LIMITS_MS) {
  const parts = stream[Symbol.asyncIterator]();
  const watch = createStallWatch(limits);
  let settled = false;
  try {
    for (;;) {
      const startedAt = Date.now();
      const next = await nextOrStall(parts, watch.limitMs());
      if (next.stalled) {
        onStall({ ...watch.state(), quietMs: Date.now() - startedAt });
        return;
      }
      if (next.done) {
        settled = true;
        return;
      }
      watch.see(next.value);
      yield next.value;
    }
  } finally {
    // Not awaited: after a stall the source may never answer, and waiting here is the freeze.
    if (!settled) parts.return?.()?.catch?.(() => {});
  }
}
