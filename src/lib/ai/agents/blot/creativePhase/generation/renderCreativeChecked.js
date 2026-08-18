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

/**
 * ⚠️ THE RETRY USED TO RESEND THE PROMPT UNTOUCHED, and measurement killed that.
 *
 * The reasoning was "the prompt is not what failed, the roll was" — reasonable,
 * and wrong. 18 generations across the three real accounts on 2026-08-15: 4
 * rerolled, and only ONE came back clean. Three reproduced the same defect,
 * because an identical prompt sent to the same model reproduces a defect the
 * PROMPT causes. Rerolling only addresses noise. Paying 22% more image spend to
 * fix a quarter of what it catches is the shape of a guard that costs money
 * without buying much.
 *
 * So the second attempt carries one short correction. The line between this and
 * "a second creative decision taken without the user" is that these say nothing
 * about WHAT the ad shows — they are rendering constraints, the same kind of
 * mechanical tail renderCreative's own contract already documents.
 *
 * ⚠️ AND IT DID NOT HELP — SAY SO. The matched re-run cleared 0 of 3, against 1 of
 * 4 before, with the shipped-defective rate flat at 17% both times. Seven rerolls
 * total is far too small to call it useless, and the correction costs nothing but
 * a few tokens on an image that was already being paid for, so it stays. But it is
 * UNPROVEN, and anyone reading this should not believe otherwise.
 *
 * What the same data DID show is that the reroll bill is not spread evenly: the
 * before/after register was 22% of generations and 71% of rerolls. Two scenes in
 * one frame is two backgrounds of incidental lettering and one label per half.
 * That is fixed where the shot is chosen, in businessTypeRegisters — which is the
 * lesson this file keeps relearning. A retry policy manages spread; it does not
 * fix a format that reliably breaks.
 *
 * ⚠️ POSITIVE, AND NAMING NO OFFENDING STRING. Stating the failure is how you get
 * it drawn again (see feedback_image_prompts_positive_and_short) — and Gemini has
 * no negative prompting at all, so "do not duplicate" is read as "duplicate".
 * Each line states the DESIRED end state and nothing else.
 */
/**
 * Every figure the prompt legitimately carried.
 *
 * ⚠️ THE PROMPT IS THE WHOLE ANSWER, which is why this needs no plumbing from the
 * caller. The art director's rule is that figures in the frame come "from the
 * facts above" — a price, a guarantee window, the terms of the live offer — and
 * those facts ARE the approved prompt. So anything monetary in the picture that
 * is not in the text that produced it was invented by the image model.
 *
 * Deliberately permissive: it collects from the whole prompt rather than trying
 * to work out which figures were meant for the screen. A false accusation costs a
 * reroll on a good ad, so the bias is toward allowing.
 */
/**
 * ⚠️ THE MULTIPLIER ARM ONLY KNEW THE ASCII LETTER x, AND THAT HOLE SHIPPED. Live
 * 2026-08-18 a carousel card for a money-back-guarantee ad rendered "ROAS 4.2×"
 * — U+00D7, the multiplication sign, which is what a model writing about a
 * multiple reaches for and what typography wants. `\d+(?:\.\d+)?x` never saw it,
 * so the whole detect-retry-strip chain below looked straight past a fabricated
 * performance figure on the one ad whose entire pitch was "we refund you if it
 * doesn't work". A guard that covers one spelling of its target covers nothing.
 *
 * Both the sign and an uppercase X now count, and a space may sit before either
 * ("3.4 ×"). Written so a bare grid spec stays invisible: "a 3x4 grid" has a word
 * character after the x, so it is not a multiple and is left alone.
 */
const FIGURE_RE = /\$\s?\d[\d,]*(?:\.\d+)?\s?[kKmM]?\b|\b\d[\d,]*(?:\.\d+)?\s?%|\b\d[\d,]*(?:\.\d+)?\s?(?:[xX]\b|×)/g;

export function figuresInPrompt(...texts) {
  const found = new Set();
  for (const t of texts) {
    for (const m of String(t || "").matchAll(FIGURE_RE)) {
      // Fold the ways of writing one multiple onto a single key, so a fact that
      // says "4.2x" still vouches for a scene that says "4.2×". Without it the
      // notation alone would read as a different, unsupported number.
      found.add(m[0].replace(/\s+/g, "").replace(/[X×]$/, "x").trim());
    }
  }
  return [...found];
}

const CORRECTIONS = {
  duplicated_text: "Each piece of text in the frame appears exactly once.",
  garbled_text: "Every word in the frame is correctly spelled and is a real word.",
  cropped_text: "Every word of the ad's own copy sits fully inside the frame, with clear margin.",
  // Worded identically to the whole-frame rule the t2i and replication paths use,
  // so a defect is corrected in the same language it was specified in.
  foreign_brand: "Every brand name and logo in the frame is this advertiser's own.",
  spec_leak: "Every label reads as a real value a customer would see.",
  // Positive, and it names what fills the surface instead of naming what has to come off —
  // a correction reading "no text" is a correction that puts text back. Worded identically
  // to artDirectAd's TEXTLESS so the reroll asks for the same picture the brief asked for.
  unwanted_text: "A plain photograph: every surface in the frame is bare, and the picture carries the ad on what it shows.",
  // Positive, and it names the desired end state rather than the offending number
  // — saying "no invented figures" would put figures in the model's head, which is
  // exactly how a prior version of the art-director rule summoned "No figures, no
  // percentages" into a rendered scene.
  invented_figure: "Inside the interface, the words and shapes carry the meaning: a status, a step name, a bar filled part-way.",
  // Positive, and it asks for the thing that actually identifies a company at feed
  // scale: its NAME, set as readable type. A bare mark is what produced the blob.
  advertiser_unidentifiable: "The advertiser's name is set as legible type in the frame, large enough to read at thumbnail size.",
};

/** The mechanical tail for a reroll — one line per defect found, in a stable order. */
export function correctionFor(defects) {
  const lines = (defects || []).map((d) => CORRECTIONS[d]).filter(Boolean);
  return lines.length ? [...new Set(lines)].join(" ") : "";
}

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
 * @param {boolean} [args.textless] — this ad was built to carry no text of its own, so text
 *   in the finished frame is a defect. Off by default: silence has to be asked for.
 * @param {boolean} [args.enabled] — false skips inspection entirely
 * @param {Object} [args.meter]
 * @returns {Promise<{ok, url, width, height, inspection, retried}>}
 */
export async function renderCreativeChecked({
  renderArgs, advertiser = null, headline = null, textless = false, enabled = true, meter,
} = {}) {
  const first = await renderCreative(renderArgs);
  if (!enabled || !first?.ok || !first?.url) return { ...first, inspection: null, retried: false };

  const allowedFigures = figuresInPrompt(renderArgs?.approvedPrompt, headline);
  const inspection = await inspectAdImage({
    imageUrl: first.url, advertiser, headline, allowedFigures, textless, meter,
  });
  if (inspection.usable) return { ...first, inspection, retried: false };

  console.warn(
    `[renderCreativeChecked] rerolling — ${inspection.defects.join(", ")}`
    + `${inspection.notes ? `: ${inspection.notes}` : ""}`,
  );

  // The SCENE is untouched — only a mechanical correction is appended, so the
  // picture the owner approved is still the picture being rendered. See CORRECTIONS.
  const correction = correctionFor(inspection.defects);
  const second = await renderCreative(
    correction
      ? { ...renderArgs, approvedPrompt: `${renderArgs.approvedPrompt} ${correction}` }
      : renderArgs,
  );
  if (!second?.ok || !second?.url) return { ...first, inspection, retried: true };

  // ⚠️ allowedFigures RIDES ON THE RE-CHECK TOO. Left off, the reroll is judged against
  // "no figures were supplied", so every price the ad legitimately carries reads as
  // invented — and `better()` then picks by defect count between two inspections that were
  // not asked the same question. `textless` has the same problem in the other direction.
  const secondInspection = await inspectAdImage({
    imageUrl: second.url, advertiser, headline, allowedFigures, textless, meter,
  });
  const winner = better(
    { result: first, inspection },
    { result: second, inspection: secondInspection },
  );
  return { ...winner.result, inspection: winner.inspection, retried: true };
}
