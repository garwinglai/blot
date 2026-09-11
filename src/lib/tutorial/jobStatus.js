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
