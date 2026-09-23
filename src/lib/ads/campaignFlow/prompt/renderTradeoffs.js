/**
 * The tradeoffs in the plan, assembled from the record rather than retold by the model.
 *
 * ⚠️ THE MODEL WAS DROPPING THEM, AND IT DROPPED THE BAD NEWS. `checkStrategy` works these
 * out from the numbers and writes each one as a finished sentence; `renderStrategyBlock`
 * puts them in the prompt under the heading "TRADEOFFS THE OWNER HAS TO HEAR". Live
 * 2026-09-23 it raised four and the handoff carried two. The two that went missing were
 * "break-even after the offer rests on a margin cost nobody has confirmed" and "calling a
 * winner takes about 108 days, so the call lands after the window" — the two that
 * undercut the campaign it had just finished building.
 *
 * That is the shape of the failure, not an accident of one turn: a model writing "here is
 * your campaign, it is built" trims the lines that argue against it. Everything upstream
 * was already right — the maths, the sentence, the block in the prompt — and the only
 * unreliable step was asking a model to repeat something.
 *
 * So it is no longer asked. Same rule the ads document is built on: what the owner reads
 * is assembled from what is on record, and the model writes what only it can write.
 *
 * Pure. Empty string when there is nothing to say, so a clean plan adds no furniture.
 */
import { currentStrategy } from "../strategy/strategyRecord";

/**
 * @param {Object|null} strategy the campaign_strategy record
 * @returns {string} markdown, or "" when the plan has no tradeoffs to report
 */
export function renderTradeoffs(strategy) {
  const warnings = currentStrategy(strategy)?.warnings || [];
  /**
   * ⚠️ DEDUPED BY CODE, NOT BY TEXT. Two checks can reach the same conclusion from
   * different numbers, and printing the sentence twice reads as a stutter rather than as
   * two findings.
   */
  const seen = new Set();
  const lines = [];
  for (const warning of warnings) {
    const say = typeof warning?.say === "string" ? warning.say.trim() : "";
    const code = warning?.code || say;
    if (!say || seen.has(code)) continue;
    seen.add(code);
    lines.push(`- ${say}`);
  }
  if (!lines.length) return "";

  // Named for what they are. Every one of these is something the plan gives up or cannot
  // yet know, and an owner about to spend money is owed the complete list in one place.
  return ["**The tradeoffs in this plan**", ...lines].join("\n");
}
