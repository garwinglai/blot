/**
 * How much of a chat turn's 300s is left for the ad writer and the drawing.
 *
 * ⚠️ VERCEL STOPS A TURN AT 300s, MID-WORK (pre-launch audit 2026-10-11). "Make me 3 ads" writes and
 * draws in one turn and measured 255s; past the wall the drawing in flight is lost after its
 * credits were reserved, and the chat gets no reply. So the writer skips its extra rounds when the
 * turn is short, and the drawing gets what is left, never more than a build ad.
 */
export const CHAT_RENDER_BUDGET_MS = 150000;
const TURN_MS = 300000;
const REPLY_RESERVE_MS = 60000;
const MOST_RENDER_MS = 190000;
// What one ad's drawing needs at the least: a picture drawn and looked at, or a first layout.
const DRAW_RESERVE_MS = 100000;

/**
 * ⚠️ THE DRAWING GETS WHAT IS LEFT OF THE TURN (reference trial 2026-10-03). A fixed 150s shipped a
 * Blot reference ad with its headline under a card when the next layout would have fit: the read
 * and the writer had been quick. A slow writer, the other way, left 150s too much. A run with no
 * turn (a trial script, a campaign build) keeps 150s. Pure.
 */
export function chatRenderBudget(ctx, now = Date.now()) {
  if (!ctx?.turnStartedAt) return CHAT_RENDER_BUDGET_MS;
  return Math.max(0, Math.min(MOST_RENDER_MS, TURN_MS - (now - ctx.turnStartedAt) - REPLY_RESERVE_MS));
}

/**
 * When the writer must be done, as a timestamp, or null outside a chat turn. `drawing`: the ad is
 * drawn in the same turn, so the drawing's time is kept back. Pure.
 */
export function writerDeadline(ctx, { drawing = false } = {}) {
  if (!ctx?.turnStartedAt) return null;
  return ctx.turnStartedAt + TURN_MS - REPLY_RESERVE_MS - (drawing ? DRAW_RESERVE_MS : 0);
}
