/**
 * ⚠️ THE COMPETITOR ROW ONLY EXISTS WHEN THE FEATURE IS ON, and it is OFF by
 * default — see competitorResearchEnabled.js. These tests describe the
 * checklist as it behaves with the feature enabled, which is the contract that
 * has to keep working for the day it comes back. The disabled shape is asserted
 * in competitorResearchEnabled.test.js.
 */
vi.mock("@/lib/ads/research/competitorResearchEnabled", () => ({
  COMPETITOR_RESEARCH_ENABLED: true,
}));

/**
 * ⚠️ THE LANDING-PAGE ROW IS THE SAME STORY — off by default, see
 * landingPageEnabled.js. Same reasoning as the mock above: these describe the
 * checklist with the feature on, so the contract survives being switched back.
 */
vi.mock("@/lib/ads/landing/landingPageEnabled", () => ({
  LANDING_PAGE_ENABLED: true,
}));

import { describe, it, expect, vi } from "vitest";
import { progressFromLead } from "../progressFromLead";

const done = (extra) => ({ stage: "done", ...extra });

describe("the checklist after a reload", () => {
  it("says nothing until the analysis has finished", () => {
    // Mid-flight the stream is the truth; the row is not yet.
    expect(progressFromLead({ stage: "analyzing", brand: {} })).toEqual([]);
    expect(progressFromLead(null)).toEqual([]);
  });

  it("marks every step done from what the row holds", () => {
    const out = progressFromLead(done({
      brand: { pages_read: 7, analysis: { industry: "Pets & Animals" } },
      audit: { status: "ok" },
      competitors: { brands: [{}, {}, {}] },
    }));
    expect(out.every((s) => s.done)).toBe(true);
    expect(out.every((s) => !s.failed)).toBe(true);
    expect(out.find((s) => s.step === "crawl").status).toBe("Read 7 pages");
    expect(out.find((s) => s.step === "industry").status).toBe("Pets & Animals");
    expect(out.find((s) => s.step === "competitors").status).toBe("Found 3 competitors");
  });

  /**
   * ⚠️ THE STEP THAT NEVER FINISHED. The stream replay predates the competitor
   * step and never learned to send it, so this row sat pending forever on a
   * completed analysis. Deriving from the row is what makes that impossible.
   */
  it("finishes the competitor row even when the search could not run", () => {
    const out = progressFromLead(done({ brand: {}, audit: {} }));
    const step = out.find((s) => s.step === "competitors");
    expect(step.done).toBe(true);
    expect(step.failed).toBe(true);
  });

  /**
   * ⚠️ A SEARCH THAT FOUND NOBODY IS NOT A FAILED SEARCH, and reading it as one
   * put "finding who else advertises here failed" under a run where seven terms
   * went out and every advertiser was correctly rejected. The stored row is the
   * difference: an empty result means it ran, null means it could not.
   */
  it("does not call an empty search a failure", () => {
    const out = progressFromLead(done({
      brand: {}, audit: {}, competitors: { brands: [], keywords: ["a", "b", "c"] },
    }));
    const step = out.find((s) => s.step === "competitors");
    expect(step.done).toBe(true);
    expect(step.failed).toBeUndefined();
    expect(step.status).toBe("Searched 3 terms, no one is advertising");
  });

  it("says which half is missing rather than claiming both worked", () => {
    const out = progressFromLead(done({ brand: { analysis: {} }, audit: null }));
    expect(out.find((s) => s.step === "page").failed).toBe(true);
    expect(out.find((s) => s.step === "analysis").failed).toBe(false);
  });

  it("counts one page and one competitor without a plural", () => {
    const out = progressFromLead(done({
      brand: { pages_read: 1 }, competitors: { brands: [{}] },
    }));
    expect(out.find((s) => s.step === "crawl").status).toBe("Read 1 page");
    expect(out.find((s) => s.step === "competitors").status).toBe("Found 1 competitor");
  });
});

describe("the checklist off the walled brand read", () => {
  /**
   * Before signup the browser holds only counts for the walled tabs (see
   * leadStore.toPublicBrand). The checklist must say the same things off those
   * counts as it does off a claimed row's full fields.
   */
  it("reads the counts toPublicBrand sends", async () => {
    const { toPublicBrand } = await import("../leadStore");
    const full = {
      pages_read: 3,
      analysis: { business_name: "Acme", target_audience: "Cooks", colors: ["#111", "#222"], detected_fonts: ["Inter"], value_props: ["a", "b"] },
      feedstock: { brand_voice_examples: ["x"] },
    };
    const facts = (brand) => progressFromLead({ stage: "done", brand }).flatMap((r) => r.facts || []);
    expect(facts(toPublicBrand(full))).toEqual(facts(full));
    expect(facts(full).map((f) => f.key)).toEqual(["more", "colors", "fonts", "name", "props", "audience", "voice"]);
  });
});
