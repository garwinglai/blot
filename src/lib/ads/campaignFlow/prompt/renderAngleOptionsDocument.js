/**
 * The angle menu the owner reads, assembled in code from the options on record.
 *
 * ⚠️ ASSEMBLED, FOR THE SAME REASON THE ADS ARE (see renderAdsDocument). What the owner
 * picks from has to be exactly what the ads step then executes. A model retelling its own
 * list drops one, renumbers another, or offers a way out that does not exist — and here
 * the way out IS the feature: "have Blot select" has to be on every one of these messages
 * or the step can only be finished by typing.
 *
 * ⚠️ THE COUNT COMES FROM THE BUDGET, NOT FROM BLOT. `deriveAdCapacity` already decides how
 * many ads the money can read, and the same figure caps how many arguments are worth
 * testing. Letting the model say the number would let it say a different one each turn.
 * Pure.
 */
import { BLOT_PICKS_TEXT } from "../angles/anglePickRecord";
import { deriveAdCapacity } from "../angles/adCapacity";

const say = (label, text) => `[${label}](/action/say?text=${encodeURIComponent(text)})`;

/**
 * How many angles this budget is worth testing.
 *
 * The ad ceiling is the honest cap: an angle needs at least one ad, so more angles than
 * ads cannot be run. Never less than one, and never more than what was put up.
 */
export function angleCount(research, optionCount) {
  const max = deriveAdCapacity(research)?.max_ads;
  const capped = Number.isInteger(max) && max > 0 ? max : 2;
  return Math.max(1, Math.min(capped, optionCount || 1));
}

/**
 * The label only. Owner call 2026-09-28: a list of arguments is easier to scan as short
 * labels, and each option's full case still reaches the concepts step from the record.
 */
const bullet = (option, i) => `${i + 1}. **${String(option?.label || "").trim()}**`;

/**
 * The whole message: who Blot thinks this is for, what the budget carries, the options,
 * and the three ways to answer.
 *
 * Returns "" when nothing is on record, so the caller falls back to what Blot actually
 * said rather than printing an empty menu.
 */
export function renderAngleOptionsDocument({ anglePick, research = null } = {}) {
  const version = anglePick?.versions?.length
    ? anglePick.versions.find((v) => v.n === anglePick.current) || anglePick.versions.at(-1)
    : null;
  const options = version?.options || [];
  if (!options.length) return "";

  const n = angleCount(research, options.length);
  const buyerRead = String(version.buyer_read || "").trim();
  const changed = String(version.change_summary || "").trim();
  const heard = String(version.heard || "").trim();

  const plural = n === 1 ? "one angle" : `${n} angles`;
  /**
   * ⚠️⚠️ THE CEILING IS MEASURED IN ADS, AND THIS LINE WAS SPENDING IT AS ANGLES.
   *
   * `angleCount` returns `deriveAdCapacity().max_ads` — how many ADS the money can read —
   * and the sentence called it an angle count. So an owner on $50/day was told "2 angles",
   * picked two, and the ads step wrote two executions of each: four ads on a budget that
   * reads two. Owner, 2026-09-25: "says budget cleanly supports 2, then why does blot offer
   * 4 ads?" The number was never wrong; the unit was.
   *
   * Saying both, and what one costs in the other, is what makes the next message stop being
   * a surprise. An angle needs at least one ad, so angles can never exceed ads.
   */
  const maxAds = deriveAdCapacity(research)?.max_ads;
  const adsWord = Number.isInteger(maxAds) && maxAds > 0
    ? `${maxAds} ad${maxAds === 1 ? "" : "s"}`
    : null;
  // ⚠️ n can never exceed maxAds (angleCount caps it), so there are exactly two cases, and
  // "one ad each" is only true in the first. Claiming it when the budget carries more ads
  // than there are angles would be the same unit error one layer down.
  const split = maxAds > n
    ? `enough for **${plural}**, with room for more than one ad each`
    : `**${plural}**, one ad each`;
  /**
   * ⚠️ SAY WHAT THE NUMBER IS AND WHY IT IS THE NUMBER. "Your budget reads about 2 ads
   * cleanly" was true and meant nothing to an owner who does not know an ad needs its own
   * share of spend before its results say anything. Owner call 2026-09-28: every step says
   * what it is asking and why, explicitly.
   */
  const budgetLine = adsWord
    ? `Your budget reads about **${adsWord}** cleanly, ${split}. Each ad needs enough spend behind it for its results to mean something, so more ads than that and none of them get a clear answer. Fewer angles means more executions of the ones you keep.`
    : `Your budget reads **${plural}** cleanly. Each ad needs enough spend behind it for its results to mean something, so this is as many as it can test fairly.`;
  const whyPick = "An angle is the reason an ad gives this buyer to act. Testing them side by side tells you which reason actually moves your buyer, and the next campaign builds on the winner. Here are the ones I'd test, strongest first.";

  /**
   * ⚠️ THE COUNT OPENS THE MESSAGE. Owner call 2026-09-28: the first thing the angle step
   * says is how many ads the budget can test, because that number decides how many of the
   * options below are worth keeping. Their own angle is invited as an equal answer.
   */
  return [
    // A revision's change_summary already answers what they just said, so heard is the first set's.
    changed || heard || null,
    budgetLine,
    /**
     * ⚠️ IT HAS TO SAY WHAT IT IS. `buyer_read` was printed as a bare paragraph, so the
     * message opened with an unattributed description of a founder and the owner had to
     * work out that it was Blot's read of THEIR buyer. Owner, 2026-09-25: "it talks about
     * it randomly without prefacing it".
     */
    buyerRead ? `Here's the buyer I'm writing these for.\n\n${buyerRead}` : null,
    whyPick,
    options.map(bullet).join("\n"),
    `Pick ${n === 1 ? "the one" : `${n}`} you want to test, type an angle of your own, or go with mine.`,
    say(BLOT_PICKS_TEXT, BLOT_PICKS_TEXT),
  ].filter(Boolean).join("\n\n");
}
