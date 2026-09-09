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
