/**
 * Every outcome of a website scrape says something different.
 *
 * ⚠️ TWO OF THEM ARE INVISIBLE IN THE NUMBERS. "Nothing new" and "found nothing" both
 * come back as a count of zero and mean opposite things: one says the owner's list is
 * already complete, the other says the crawl came up empty and they should add a product
 * by hand. Collapsing them is how somebody clicks four more times waiting for a
 * different answer.
 */

import { describe, it, expect } from "vitest";
import { describeScrapeOutcome } from "../scrapeOutcome";

const ok = { ok: true };
const failed = { ok: false, status: 500 };
const unprocessable = { ok: false, status: 422 };

describe("something was added", () => {
  it("counts the products and points at the next job", () => {
    const out = describeScrapeOutcome(ok, { count: 7, duplicates: 0 });
    expect(out.tone).toBe("ok");
    expect(out.title).toBe("Added 7 products");
    expect(out.detail).toMatch(/price and margin/);
  });

  it("says product, not products, for one", () => {
    expect(describeScrapeOutcome(ok, { count: 1 }).title).toBe("Added 1 product");
  });

  it("mentions skipped duplicates when there were some", () => {
    const out = describeScrapeOutcome(ok, { count: 3, duplicates: 2 });
    expect(out.detail).toMatch(/2 were already in your list/);
  });

  it("keeps the singular right for one skipped duplicate", () => {
    expect(describeScrapeOutcome(ok, { count: 3, duplicates: 1 }).detail)
      .toMatch(/1 was already in your list, so it was skipped/);
  });

  it("never reports zero skipped, which reads like a partial failure", () => {
    expect(describeScrapeOutcome(ok, { count: 3, duplicates: 0 }).detail).not.toMatch(/skipped/);
  });
});

describe("nothing was added, and why matters", () => {
  it("tells an owner whose list is already complete that it is", () => {
    const out = describeScrapeOutcome(ok, { count: 0, duplicates: 4 });
    expect(out.tone).toBe("ok");
    expect(out.title).toBe("Nothing new to add");
    expect(out.detail).toMatch(/already in your list/);
  });

  it("tells an owner whose site yielded nothing to add one by hand", () => {
    const out = describeScrapeOutcome(ok, { count: 0, duplicates: 0 });
    expect(out.tone).toBe("warn");
    expect(out.title).toBe("No products found");
    expect(out.detail).toMatch(/manually/);
  });

  it("does not use the same words for those two", () => {
    expect(describeScrapeOutcome(ok, { count: 0, duplicates: 4 }).title)
      .not.toBe(describeScrapeOutcome(ok, { count: 0, duplicates: 0 }).title);
  });
});

describe("it failed", () => {
  it("names the fix when there is no website on file", () => {
    // The one failure the owner can act on, so it says where to go rather than asking
    // them to try again into the same wall.
    const out = describeScrapeOutcome(unprocessable, { error: "no_site" });
    expect(out.tone).toBe("warn");
    expect(out.detail).toMatch(/brand kit/);
  });

  it("owns a real failure rather than blaming the owner's site", () => {
    const out = describeScrapeOutcome(failed, {});
    expect(out.tone).toBe("error");
    expect(out.detail).toMatch(/on our end/);
  });

  it("treats a missing body on a failure as a failure, not as an empty result", () => {
    expect(describeScrapeOutcome(failed).tone).toBe("error");
    expect(describeScrapeOutcome(undefined, {}).tone).toBe("error");
  });
});

describe("every outcome is renderable", () => {
  const cases = [
    [ok, { count: 2 }], [ok, { count: 0, duplicates: 1 }], [ok, { count: 0 }],
    [unprocessable, { error: "no_site" }], [failed, {}],
  ];

  it("always returns a known tone, a title and a detail", () => {
    for (const [res, data] of cases) {
      const out = describeScrapeOutcome(res, data);
      expect(["ok", "warn", "error"], JSON.stringify(data)).toContain(out.tone);
      expect(out.title.length).toBeGreaterThan(0);
      expect(out.detail.length).toBeGreaterThan(0);
    }
  });

  it("gives each case its own title", () => {
    const titles = cases.map(([res, data]) => describeScrapeOutcome(res, data).title);
    expect(new Set(titles).size).toBe(titles.length);
  });
});
