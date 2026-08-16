/**
 * renderCreativeChecked — render an ad, look at it, and roll again if it came
 * out broken.
 *
 * A wrapper rather than logic inlined at the call sites, because there are two
 * render paths (a replication of a user's reference, and a generated scene) and
 * a defect is equally likely on either. One wrapper means the retry policy is
 * stated once and cannot drift between them.
 *
 * ⚠️ WHY A RETRY AND NOT A BETTER PROMPT. Dogfooded 2026-08-15: the SAME code
 * over the same three angles, run twice minutes apart, produced a broken ad in
 * one run and the best ad of the day in the other. Run-to-run variance was
 * larger than the difference between any two versions of the prompt tested that
 * day. Prompt work moves the average; the reader never sees the average, they
 * see the one ad they got. A reroll is the only thing that addresses spread.
 *
 * COST. One extra vision call per ad (cheap, on the chat tier), plus one extra
 * image ONLY for the ads that actually failed. On the observed defect rate of
 * roughly one in three to one in six, that lands near 1.2-1.4x of image spend —
 * as against 3x for generating three of everything and picking, which would eat
 * a third of a free trial on images nobody ever sees.
 *
 * ⚠️ ONE RETRY, NEVER MORE. Two rerolls double the worst case for an ad that may
 * be failing for a reason rerolling cannot fix (a headline too long to set, a
 * palette with no contrast), and a build that can spend unboundedly on one bad
 * box is worse than a build that ships a flawed ad. If the second attempt is also
 * broken, the BETTER of the two ships and the defects ride back to the caller.
 *
 * ⚠️ IT FAILS OPEN, inherited from inspectAdImage: an inspection that errors or
 * times out returns "usable", so a check that breaks costs nothing but the call.
 */

import { renderCreative } from "@/lib/ads/creative/renderCreative";
import { inspectAdImage } from "./inspectAdImage";

/** Fewer defects wins; a tie keeps the first, which is the one the set was built around. */
function better(a, b) {
  if (!b?.result?.ok) return a;
  if (!a?.result?.ok) return b;
  return (b.inspection?.defects?.length || 0) < (a.inspection?.defects?.length || 0) ? b : a;
}

/**
 * @param {Object} args
 * @param {Object} args.renderArgs — passed straight through to renderCreative
 * @param {string} [args.advertiser] — so the advertiser's own mark is not called foreign
 * @param {string} [args.headline] — the string this ad was built to carry
 * @param {boolean} [args.enabled] — false skips inspection entirely
 * @param {Object} [args.meter]
 * @returns {Promise<{ok, url, width, height, inspection, retried}>}
 */
export async function renderCreativeChecked({
  renderArgs, advertiser = null, headline = null, enabled = true, meter,
} = {}) {
  const first = await renderCreative(renderArgs);
  if (!enabled || !first?.ok || !first?.url) return { ...first, inspection: null, retried: false };

  const inspection = await inspectAdImage({ imageUrl: first.url, advertiser, headline, meter });
  if (inspection.usable) return { ...first, inspection, retried: false };

  console.warn(
    `[renderCreativeChecked] rerolling — ${inspection.defects.join(", ")}`
    + `${inspection.notes ? `: ${inspection.notes}` : ""}`,
  );

  // The SAME prompt deliberately. The prompt is not what failed — the roll was —
  // and rewriting it here would make the retry a second creative decision taken
  // without the user, on a path they never see.
  const second = await renderCreative(renderArgs);
  if (!second?.ok || !second?.url) return { ...first, inspection, retried: true };

  const secondInspection = await inspectAdImage({ imageUrl: second.url, advertiser, headline, meter });
  const winner = better(
    { result: first, inspection },
    { result: second, inspection: secondInspection },
  );
  return { ...winner.result, inspection: winner.inspection, retried: true };
}
