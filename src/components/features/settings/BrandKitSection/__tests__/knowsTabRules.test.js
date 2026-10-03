import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { createElement as h } from "react";

vi.mock("@/hooks", () => ({
  useBusinessFacts: () => ({ facts: [], status: "ready", hasSite: true, loading: false }),
  useFactExamples: () => ({ examples: [], loading: false }),
}));
const { default: KnowsTab } = await import("../KnowsTab/KnowsTab");

const brandKit = {
  restrictedTopics: [{ topic: "Prices or discounts", reason: "Quoted in person" }],
  wordsToAvoid: ["cheap"],
  updateRestrictedTopics: () => {},
  updateWordsToAvoid: () => {},
  lockedFields: { fields: ["words_to_avoid"] },
  toggleLock: () => {},
};

describe("Business Context rule sections", () => {
  it("shows Off-limits with its reason and Words to avoid with its lock", () => {
    const html = renderToStaticMarkup(h(KnowsTab, { brandKit }));
    expect(html).toContain('aria-label="Add to Off-limits"');
    expect(html).toContain("Prices or discounts");
    expect(html).toContain("Quoted in person");
    expect(html).toContain('aria-label="Add to Words to avoid"');
    expect(html).toContain("cheap");
    expect(html).toContain('aria-label="Unlock Words to Avoid"');
  });
});
