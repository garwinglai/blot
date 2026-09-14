import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";

const read = (f) =>
  readFileSync(join(process.cwd(), "src/components/features/tutorial", f), "utf8");

/**
 * Source-text assertions, because this suite has no DOM. The route's own
 * behaviour is covered in api/tutorial/meta-summary/__tests__; what is left
 * here is the client-side rules that decide whether a true answer ever
 * reaches the screen. Neither throws when it breaks.
 */
describe("what the tutorial asks Meta", () => {
  it("still reports whether Meta actually answered", () => {
    expect(read("useMetaSummary.js")).toContain("connected");
  });

  /**
   * The `meta` step completes on `ad_account_id` alone, so the campaigns
   * step can become current and fetch this summary while the pixel selector
   * is still open on top of it. It must re-read once a pixel is saved rather
   * than holding the cached answer for the whole deduping interval.
   */
  it("re-reads the summary when a pixel is saved", () => {
    const src = read("useMetaSummary.js");
    expect(src).toContain("meta-pixels-updated");
    expect(src, "must actually revalidate, not just listen").toMatch(/mutate\(\)/);
    expect(src, "must not leak the listener").toContain("removeEventListener");
  });

  /**
   * This is a Meta API call inside a transcript that re-renders on every
   * tutorial write, so it must stay a response to a real write rather than
   * becoming ordinary polling.
   */
  it("still refuses to poll", () => {
    const src = read("useMetaSummary.js");
    expect(src).toMatch(/revalidateOnFocus:\s*false/);
    expect(src).toMatch(/revalidateOnReconnect:\s*false/);
    expect(src, "no interval polling").not.toMatch(/refreshInterval/);
  });
});
