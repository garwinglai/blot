/**
 * How many results it takes before a number means something — the floors, in one place.
 *
 * ⚠️ THIS EXISTS BECAUSE THE PLAN AND THE READ WERE QUOTING DIFFERENT NUMBERS FOR THE SAME
 * QUESTION, AND THE OWNER SAW BOTH. Audited 2026-09-21 against every analysis ever written:
 *
 *   - the strategy document told the owner "a first read of what a lead really costs needs
 *     about 25 of them" (`testReads.js`, off MIN_CONVERSIONS_PER_AD)
 *   - the analyzer called a cost readable at 10 (`MIN_CONVERSIONS_FOR_ECON`), dated its
 *     readiness projection against 10, and let the guard kill an ad at 10
 *   - and a live read said so out loud: "about 63 days from the ~10 leads Meta needs to trust
 *     a cost figure" — on a campaign whose own plan had promised 25
 *
 * Two numbers for one question is not a rounding difference; it reads as Blot changing its
 * story after the owner spent the money. So each floor below is named for the QUESTION it
 * answers, and every surface imports the one that matches the question it is asking.
 *
 * The three questions are genuinely different, which is why this is three constants and not
 * one. Pricing a single thing needs fewer observations than comparing two things, and both are
 * separate from what Meta's optimizer needs to work at all.
 */

/**
 * Enough results to say what ONE result costs.
 *
 * A point estimate on a single sample, so this is the loosest floor. Below it a cost per
 * result is reported but flagged low-confidence, `projectReadiness` dates the wait against it,
 * and the guard refuses to kill an entity that has not reached it (a thin loser may just be a
 * starved one). It is NOT enough to compare two ads — that is the next constant down.
 */
export const RESULTS_TO_PRICE_ONE = 10;

/**
 * Enough results PER SIDE to call one ad or angle the winner over another.
 *
 * Comparing two rates needs materially more than estimating one, and this is the number the
 * strategy document promises the owner and sizes the ad count from (`computeAdsPerAdSet`,
 * `computeTestSize`) — so a plan never proposes more ads than its budget can make readable.
 *
 * ⚠️ `gradeConfidence` IN evaluateAdWinners STILL BLESSES A WINNER AT 15, NOT THIS. That gap is
 * deliberate for now and is the one contradiction this module does not resolve: closing it is a
 * policy call (a stricter bar means fewer lessons reach `winning_angles`, and that store is
 * nearly empty), not a refactor. Do not quietly align them — decide it.
 */
export const RESULTS_TO_CALL_A_WINNER = 25;

/**
 * Meta's learning-phase exit bar: ~50 optimization events per ad set per ROLLING 7 days.
 *
 * ⚠️ A FACT ABOUT THE PLATFORM, NOT A BLOT OPINION — it is the denominator that turns a daily
 * budget from a number into a constraint. Source: Meta Business Help Center, "About the learning
 * phase". Reviewed 2026-08.
 *
 * ⚠️ IT IS A RATE AGAINST A ROLLING WINDOW, NOT A TOTAL TO SAVE UP TO. Below 50/week an ad set
 * never reaches the bar, it only sustains a shortfall — so there is no "days to reach it", and
 * anything that computes one is wrong. See `learningPace`.
 *
 * This value was copied into six modules before it lived here (priceCampaign, computeAdSetCount,
 * conversionEvidence, computeTestSize, campaignMath, gatherFacts). They all agreed, which is
 * luck rather than design: six places to edit when a platform fact moves is five chances to miss
 * one.
 */
export const META_LEARNING_EVENTS_PER_WEEK = 50;

/** Meta's hard cap on ads in a single ad set. A platform limit, not a judgment. */
export const PLATFORM_MAX_ADS_PER_AD_SET = 50;
