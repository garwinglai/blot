import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (f) =>
  readFileSync(join(process.cwd(), "src/components/features/tutorial", f), "utf8");

/**
 * ⚠️ SOURCE-TEXT ASSERTIONS, BECAUSE THIS SUITE HAS NO DOM. The route's own
 * behaviour is covered properly in api/tutorial/meta-summary/__tests__; what is
 * left here is the pair of client-side rules that decide whether a true answer
 * ever reaches the screen — one about not answering early, one about noticing
 * when the answer changes. Neither throws when it breaks.
 */
describe("what the tutorial asks Meta", () => {
  /**
   * ⚠️ THE PIXEL CLAIM MOVED WITH THE STEP THAT MADE IT. The campaigns step read
   * the pixel and the campaign names back to the owner, and it was cut with the
   * rest of the panel tour. The hook survives because the to-do list still asks
   * whether there is anything to analyze at all.
   */
  it("still reports whether Meta actually answered", () => {
    expect(read("useMetaSummary.js")).toContain("connected");
  });

  /**
   * ⚠️ THE PIXEL IS PICKED AFTER THIS IS ALREADY CACHED. The `meta` step
   * completes on `ad_account_id` alone, so the campaigns step becomes current and
   * fetches this summary while the pixel selector is still open on top of it. The
   * answer was then held for the whole deduping interval with focus and reconnect
   * revalidation both off, so picking a pixel changed nothing on screen.
   */
  it("re-reads the summary when a pixel is saved", () => {
    const src = read("useMetaSummary.js");
    expect(src).toContain("meta-pixels-updated");
    expect(src, "must actually revalidate, not just listen").toMatch(/mutate\(\)/);
    expect(src, "must not leak the listener").toContain("removeEventListener");
  });

  /**
   * ⚠️ THE ONE-CALL CONTRACT SURVIVES. This is a Meta API call inside a
   * transcript that re-renders on every tutorial write, so the fix must stay a
   * response to a real write rather than becoming ordinary polling.
   */
  it("still refuses to poll", () => {
    const src = read("useMetaSummary.js");
    expect(src).toMatch(/revalidateOnFocus:\s*false/);
    expect(src).toMatch(/revalidateOnReconnect:\s*false/);
    expect(src, "no interval polling").not.toMatch(/refreshInterval/);
  });
});
