/**
 * Has the landing page read the tutorial started actually finished?
 *
 * ⚠️ "A NEW AUDIT LANDED", NOT "AN AUDIT EXISTS", AND THE DIFFERENCE IS A JOB
 * THAT RUNS INVISIBLY. `hasFullAudit` is true for any account that has ever had
 * a landing page read, but `runLandingAudit` runs regardless — a fresh minute of
 * work and real credits every time. Keying "done" off existence meant that on
 * any account with an older audit the job was born finished: the progress row
 * above the composer never opened, the step card ticked itself the instant it
 * appeared, and the read carried on behind both with nothing on screen saying
 * so. Measured on a live replay: four audits from that morning, a fifth
 * genuinely written 84 seconds after the step ran, and no sign of it anywhere.
 *
 * Both sides of the comparison are written by the server — `startedAt` by
 * POST /api/tutorial, `latestAuditAt` by the row itself — so a browser clock
 * that is minutes out cannot decide whether a one-minute job has finished.
 *
 * ⚠️ NO STAMP MEANS FALL BACK TO EXISTENCE. Two cases land here and both want
 * the old answer: a step nobody has started yet, and an account already
 * mid-tutorial when this shipped, whose `done.page_scan` is a literal `true`.
 *
 * @param {string|boolean|null|undefined} startedAt `progress.done.page_scan`
 * @param {{ hasFullAudit?: boolean, latestAuditAt?: string|null }} signals
 */
export function isPageAuditFresh(startedAt, signals) {
  if (!signals?.hasFullAudit) return false;
  const started = Date.parse(typeof startedAt === "string" ? startedAt : "");
  if (Number.isNaN(started)) return true;
  const landed = Date.parse(signals?.latestAuditAt ?? "");
  if (Number.isNaN(landed)) return false;
  return landed > started;
}

/**
 * What the product scrape actually did, given what the route answered.
 *
 * ⚠️ THREE ANSWERS, NOT TWO, AND THE MIDDLE ONE IS THE POINT. "It found nothing"
 * and "it broke" used to collapse into one boolean called `failed`, so a site
 * that simply has no readable catalogue was reported as a defect — it wrote
 * `[tutorial] product scrape failed: 200` to the console, which Next's dev
 * overlay then presents as a Console Error, i.e. as a crash. Seen live on
 * nintendo.com: no storefront API, no crawlable product links, a correct answer.
 *
 *   "ok"      products landed, or there was nothing to add that is not already
 *             on file
 *   "empty"   the read worked and this site has no catalogue we can read. An
 *             ORDINARY OUTCOME. The walkthrough answers it in prose and asks for
 *             one product by hand; see the empty branch in TutorialStepBlock.
 *   "failed"  the request itself did not succeed. The only one with anything to
 *             diagnose, and the only one that belongs in the console.
 *
 * ⚠️ `count: 0` IS NOT EMPTY ON ITS OWN, AND READING IT AS ONE TOLD PEOPLE THEIR
 * SITE COULD NOT BE READ WHEN IT HAD BEEN READ PERFECTLY. The route answers 200
 * with a zero count in two situations that are successes:
 *
 *   skipped: "already_have"   the catalogue is already there, so it refused to
 *                             write guessed rows over real ones
 *   duplicates > 0            everything it found was already on file
 *
 * Both happen to anyone who connected Shopify during onboarding or who has run
 * the walkthrough before, which is most accounts that have products at all. They
 * got a red "Could not read products from your site" over a full Products panel.
 *
 * ⚠️ AN UNREADABLE BODY IS NOT EMPTY EITHER. `count` is then undefined, and the
 * rows are written server-side regardless — `hasProducts` is the truth about
 * whether this worked, not the shape of the reply. See the note at the top of
 * useTutorialJobs about deriving done from the data rather than from the promise.
 *
 * @param {boolean} ok `res.ok`
 * @param {{count?: number, skipped?: string, duplicates?: number}} body
 * @returns {"ok"|"empty"|"failed"}
 */
export function productScrapeOutcome(ok, body = {}) {
  if (!ok) return "failed";
  if (body?.skipped) return "ok";
  if (body?.duplicates > 0) return "ok";
  return body?.count === 0 ? "empty" : "ok";
}

/**
 * The product pull's failure as the SERVER knows it, so a reload cannot strand
 * the products step on "Still pulling your products".
 *
 * ⚠️ The browser's own record of a failure (jobFailures) is session state and
 * dies with the tab. Before this, reloading after a pull that found nothing gave
 * started + no products + no failure, which reads as "still running" forever,
 * with no card to press. Both real accounts enrolled in the tutorial ended there.
 *
 * Two server-side answers, in order:
 *   1. What scrape-products recorded (`progress.product_scan`), but only if it
 *      belongs to the latest press. A retry restamps `done.site_scan`, and an
 *      older outcome must not paint an error over the run now going.
 *   2. Time. The route cannot outlive its maxDuration (300s), so a press older
 *      than PRODUCT_SCAN_GIVE_UP_MS with no products and no record is over,
 *      whatever happened to it.
 *
 * @returns {string|null} a failure reason the step card already knows, or null.
 */
export const PRODUCT_SCAN_GIVE_UP_MS = 6 * 60 * 1000;

export function serverProductScanFailure(progress, signals, now = Date.now()) {
  if (signals?.hasProducts) return null;
  const pressed = progress?.done?.site_scan;
  if (!pressed || progress?.skipped?.site_scan) return null;

  const pressedAt = Date.parse(typeof pressed === "string" ? pressed : "");
  const record = progress?.product_scan;
  const recordAt = Date.parse(record?.at ?? "");
  if (record?.outcome && (Number.isNaN(pressedAt) || recordAt >= pressedAt)) return record.outcome;

  // A legacy `true` press has no time to measure. Treat it as over: it predates
  // this code by days.
  if (Number.isNaN(pressedAt)) return "failed";
  return now - pressedAt > PRODUCT_SCAN_GIVE_UP_MS ? "failed" : null;
}
