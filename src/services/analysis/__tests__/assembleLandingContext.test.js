/**
 * The stored page read, as Blot sees it in a chat prompt.
 *
 * ⚠️ THE TWO CALLERS DISAGREE ABOUT ONE THING: whether the owner is LOOKING at this. In the Landing
 * panel they are, and reciting the findings back is the failure mode. From a campaign-report card
 * they are not — the read is behind a button they may never press — and there the findings ARE the
 * answer. Same data, opposite instruction, which is why `onScreen` is a parameter rather than a
 * sentence the prompt hopes the model reads correctly.
 */
import { describe, it, expect } from "vitest";
import { assembleLandingContext } from "../assembleLandingContext";

const AUDIT = {
  id: "aaaa1111-0000-4000-8000-000000000001",
  url: "https://shop.com/serum",
  objective: "OUTCOME_SALES",
  status: "ok",
  verdict: "fix_first",
  summary: "The page keeps the ad's promise, but the price only appears in the cart.",
  findings: [
    { severity: "critical", issue: "Price is not on the page", fix: "Put $48 beside the Add to cart button" },
    { severity: "minor", issue: "Reviews sit below the fold", fix: "Move one up" },
  ],
  working: ["The hero matches the ad"],
  speed: null,
  platform: null,
  third_party: null,
  created_at: "2026-08-27T10:00:00Z",
};

// Minimal PostgREST-shaped stub: whatever is chained, maybeSingle resolves the row we handed in.
function client(row) {
  const q = {
    select: () => q,
    eq: () => q,
    order: () => q,
    limit: () => q,
    maybeSingle: async () => ({ data: row }),
  };
  return { from: () => q };
}

describe("assembleLandingContext", () => {
  it("carries the verdict, the findings and their fixes", async () => {
    const text = await assembleLandingContext(client(AUDIT), "u1", AUDIT.id);
    expect(text).toContain("https://shop.com/serum");
    expect(text).toContain("costing conversions");
    expect(text).toContain("Price is not on the page");
    expect(text).toContain("Put $48 beside the Add to cart button");
    expect(text).toContain("The hero matches the ad");
  });

  it("tells Blot not to recite the list when the owner is looking at it", async () => {
    const text = await assembleLandingContext(client(AUDIT), "u1", AUDIT.id);
    expect(text).toContain("open in the panel");
    expect(text).toMatch(/ON SCREEN for the owner right now/);
    expect(text).toMatch(/do not recite the list back/i);
  });

  /**
   * ⚠️ FROM A REPORT CARD, "DO NOT RECITE IT" WOULD BE THE WRONG INSTRUCTION AND "IT IS ON SCREEN"
   * WOULD BE FALSE. The owner clicked a one-line move; the read is behind a button. Telling Blot to
   * withhold the findings leaves it describing a document nobody can see.
   */
  it("says the read is NOT on screen when it came from a report card", async () => {
    const text = await assembleLandingContext(client(AUDIT), "u1", AUDIT.id, { onScreen: false });
    expect(text).not.toContain("open in the panel");
    expect(text).not.toMatch(/ON SCREEN/);
    expect(text).toMatch(/has NOT seen this read/i);
    expect(text).toMatch(/View page analysis button/);
    // The findings still travel — they are the whole reason the card links to a read.
    expect(text).toContain("Price is not on the page");
  });

  /** A read that failed must never look like a page with nothing wrong. */
  it("says plainly that nothing was read when the analysis failed", async () => {
    const text = await assembleLandingContext(client({ ...AUDIT, status: "dead", error: "404" }), "u1", AUDIT.id);
    expect(text).toMatch(/did not complete/);
    expect(text).toMatch(/Do not describe this page/);
    expect(text).not.toContain("Price is not on the page");
  });

  it("is empty with no audit, and never throws", async () => {
    expect(await assembleLandingContext(client(null), "u1", AUDIT.id)).toBe("");
    expect(await assembleLandingContext({ from: () => { throw new Error("db down"); } }, "u1", AUDIT.id)).toBe("");
  });
});
