import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { isPageAuditFresh, productScrapeOutcome, serverProductScanFailure } from "../jobStatus";

/**
 * Reproduced from a live replay: the tutorial started at 18:36, the owner ran
 * the landing page step, and the audit it started did not land until 18:38 —
 * but four audits from that morning were already on the account.
 */
const MORNING = "2026-09-08T07:51:22.439Z";
const STEP_RAN = "2026-09-08T18:36:37.000Z";
const NEW_AUDIT = "2026-09-08T18:38:01.170Z";

describe("isPageAuditFresh", () => {
  it("is not fresh while only the older audits exist — the job is still running", () => {
    expect(
      isPageAuditFresh(STEP_RAN, { hasFullAudit: true, latestAuditAt: MORNING })
    ).toBe(false);
  });

  it("is fresh once the audit this step started lands", () => {
    expect(
      isPageAuditFresh(STEP_RAN, { hasFullAudit: true, latestAuditAt: NEW_AUDIT })
    ).toBe(true);
  });

  it("is not fresh on an account that has never had a read", () => {
    expect(isPageAuditFresh(STEP_RAN, { hasFullAudit: false, latestAuditAt: null })).toBe(false);
  });

  it("falls back to existence for a step nobody has started", () => {
    expect(
      isPageAuditFresh(undefined, { hasFullAudit: true, latestAuditAt: MORNING })
    ).toBe(true);
  });

  it("falls back to existence for an account stamped before this shipped", () => {
    // `done.page_scan` was a literal `true` until the route started writing times.
    expect(isPageAuditFresh(true, { hasFullAudit: true, latestAuditAt: MORNING })).toBe(true);
  });

  it("stays running rather than guessing when the audit has no timestamp", () => {
    expect(isPageAuditFresh(STEP_RAN, { hasFullAudit: true, latestAuditAt: null })).toBe(false);
  });
});

/**
 * ⚠️ THE BUG THIS EXISTS FOR, SEEN LIVE: `[tutorial] product scrape failed: 200`.
 * The route answers 200 with `count: 0` in two situations that are successes,
 * and the client read every zero as a failure — so an owner whose products were
 * already on file was told their site could not be read, and the step briefly
 * switched to the "add one by hand" instructions over a full Products panel.
 */
describe("what the product scrape did", () => {
  it("treats a refusal over an existing catalogue as a success", () => {
    expect(productScrapeOutcome(true, { skipped: "already_have", count: 0 })).toBe("ok");
  });

  it("treats an all-duplicates run as a success", () => {
    expect(productScrapeOutcome(true, { count: 0, duplicates: 4 })).toBe("ok");
  });

  /**
   * ⚠️ EMPTY IS ITS OWN ANSWER AND IT HAS TO KEEP REPORTING. The walkthrough
   * changes its instructions when the scrape finds nothing, asking for one
   * product by hand, so swallowing this would strand somebody on a step that
   * cannot complete — but it is NOT "failed", because nothing went wrong.
   */
  it("calls a run that found nothing empty, not failed", () => {
    expect(productScrapeOutcome(true, { count: 0, duplicates: 0 })).toBe("empty");
    expect(productScrapeOutcome(true, { count: 0 })).toBe("empty");
  });

  it("fails only on a request the server refused outright", () => {
    expect(productScrapeOutcome(false, { error: "no_site", count: 0 })).toBe("failed");
    expect(productScrapeOutcome(false, {})).toBe("failed");
  });

  it("counts a successful scrape as a success", () => {
    expect(productScrapeOutcome(true, { count: 7, duplicates: 0 })).toBe("ok");
  });

  /**
   * ⚠️ AN UNREADABLE BODY IS NOT EMPTY. The rows are written server-side
   * regardless, and `hasProducts` is the truth about whether this worked. See the
   * note at the top of useTutorialJobs about deriving done from the data.
   */
  it("does not invent an empty from a body it could not parse", () => {
    expect(productScrapeOutcome(true, {})).toBe("ok");
    expect(productScrapeOutcome(true, undefined)).toBe("ok");
  });
});

/**
 * ⚠️ THE REPORTED BUG: a site with no readable catalogue produced a red Console
 * Error in the Next dev overlay — `[tutorial] product scrape failed: 200` — for
 * an outcome that is correct, expected, and already answered in prose. nintendo.com
 * answers no storefront API and links no crawlable product. Owner's call: it is
 * fine that some sites cannot be read, and the owner-facing message is the whole
 * report. Nothing about it belongs in the console.
 */
describe("how the empty result is reported", () => {
  const hook = () =>
    readFileSync(
      join(process.cwd(), "src/components/features/tutorial/useTutorialJobs.js"),
      "utf8",
    );

  it("logs no error anywhere on the product path", () => {
    // The whole callback, from the scan down to the landing audit that follows it.
    const scan = hook().split("const startPageScan")[0];
    // ⚠️ THE CALL, NOT THE WORD. The comments here explain why console.error is
    // the wrong tool for this branch, so matching the bare name fails on the
    // prose that is making the very point being asserted.
    expect(scan).not.toMatch(/console\.error\(/);
  });

  /**
   * ⚠️ A REQUEST THAT ACTUALLY FAILED STILL LEAVES A TRACE. The owner is told
   * "that did not work" and cannot report a status they never saw, so the reason
   * has to survive somewhere — as a warning, because the branch is handled.
   */
  it("keeps the status for a request that genuinely did not run", () => {
    expect(hook()).toMatch(/if \(outcome === "failed"\) \{\s*console\.warn\(/);
  });

  /**
   * ⚠️ EMPTY STILL HAS TO BE RECORDED. It is what moves the products step off
   * "still working on it"; see `scrapeRunning` in TutorialStepBlock, which holds
   * the waiting copy until something has been noted.
   */
  it("still records the empty result so the step can move on", () => {
    expect(hook()).toMatch(/outcome !== "ok"\) \{\s*noteJobFailure\("products"/);
  });
});

/**
 * ⚠️ A reload used to strand the products step on "Still pulling your products":
 * the failure lived only in the tab. Both real accounts enrolled in the tutorial
 * ended with no products and never got past it.
 */
describe("serverProductScanFailure", () => {
  const pressed = "2026-10-08T10:00:00.000Z";
  const at = (min) => Date.parse(pressed) + min * 60 * 1000;
  const progress = (extra = {}) => ({ done: { site_scan: pressed }, skipped: {}, ...extra });

  it("reads what the route recorded for this press", () => {
    const p = progress({ product_scan: { outcome: "empty", at: "2026-10-08T10:01:00.000Z" } });
    expect(serverProductScanFailure(p, {}, at(1))).toBe("empty");
  });

  it("ignores a record from before a retry", () => {
    const p = progress({ product_scan: { outcome: "failed", at: "2026-10-08T09:50:00.000Z" } });
    expect(serverProductScanFailure(p, {}, at(1))).toBeNull();
  });

  it("calls a press with no record over once the route cannot still be running", () => {
    expect(serverProductScanFailure(progress(), {}, at(2))).toBeNull();
    expect(serverProductScanFailure(progress(), {}, at(7))).toBe("failed");
  });

  it("says nothing once products exist, or before the press, or after a skip", () => {
    expect(serverProductScanFailure(progress(), { hasProducts: true }, at(30))).toBeNull();
    expect(serverProductScanFailure({ done: {}, skipped: {} }, {}, at(30))).toBeNull();
    expect(serverProductScanFailure(progress({ skipped: { site_scan: true } }), {}, at(30))).toBeNull();
  });
});

describe("how many products the tutorial pulls", () => {
  // The pull itself lives in the service the route and the signup pull share.
  const route = readFileSync(join(process.cwd(), "src/services/products/pullSiteProducts.js"), "utf8");

  // The products step asks for a margin on every product it pulled, so the
  // count IS the length of that step.
  it("pulls three for the tutorial and leaves the panel's Add menu at its own cap", () => {
    expect(route).toMatch(/const TUTORIAL_PRODUCTS = 3;/);
    expect(route).toMatch(/scrapeSiteProducts\(siteUrl, \{ limit: allowExisting \? undefined : TUTORIAL_PRODUCTS \}\)/);
  });
});
