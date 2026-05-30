import { describe, it, expect } from "vitest";
import { detectFabricatedSocialProof, fabricationCorrections } from "../fabricationGuard";

const ad = (overrides = {}) => ({
  headline: "A pad that belongs in your home",
  description: "",
  primary_text_breakdown: [
    { slot: "HOOK", text: "Your floor pad is the ugliest thing in the room.", source: null },
    { slot: "PAYOFF", text: "This one looks like it belongs.", source: null },
    { slot: "PROOF", text: "A washable cloth core, soft edges.", source: "brand_fact:washable_core" },
    { slot: "ASK", text: "See it in your space.", source: null },
  ],
  ...overrides,
});

describe("detectFabricatedSocialProof", () => {
  it("returns no findings on clean copy (specs only, no social proof)", () => {
    expect(detectFabricatedSocialProof(ad())).toEqual([]);
  });

  it("flags a rating score in an unsourced slot", () => {
    const found = detectFabricatedSocialProof(
      ad({ primary_text_breakdown: [{ slot: "PROOF", text: "Gets 10/10 from pet parents.", source: null }, { slot: "ASK", text: "Shop now.", source: null }] }),
    );
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ kind: "rating", location: "slot:PROOF" });
  });

  it("flags a 'thousands of' popularity claim in an unsourced slot", () => {
    const found = detectFabricatedSocialProof(
      ad({ primary_text_breakdown: [{ slot: "HOOK", text: "Thousands of pet parents switched.", source: null }, { slot: "ASK", text: "Join them.", source: null }] }),
    );
    expect(found.some((f) => f.kind === "popularity" || f.kind === "count")).toBe(true);
  });

  it("flags a 'loved by N' claim", () => {
    const found = detectFabricatedSocialProof(
      ad({ primary_text_breakdown: [{ slot: "PROOF", text: "Loved by 9,000 design-forward homes.", source: null }, { slot: "ASK", text: "See it.", source: null }] }),
    );
    expect(found.length).toBeGreaterThan(0);
  });

  it("does NOT flag the same claim when the slot cites a source", () => {
    const found = detectFabricatedSocialProof(
      ad({ primary_text_breakdown: [{ slot: "PROOF", text: "Rated 4.8/5 by verified buyers.", source: "review:r1" }, { slot: "ASK", text: "Shop now.", source: null }] }),
    );
    expect(found).toEqual([]);
  });

  it("does NOT flag legit product specs and prices", () => {
    const found = detectFabricatedSocialProof(
      ad({
        headline: "Still cold 24 hours later",
        primary_text_breakdown: [
          { slot: "HOOK", text: "Lukewarm by lunch?", source: null },
          { slot: "PROOF", text: "A 4-layer core holds 3 cups before it ever reaches the floor.", source: "brand_fact:core" },
          { slot: "ASK", text: "Just $39, free returns.", source: null },
        ],
      }),
    );
    expect(found).toEqual([]);
  });

  it("does NOT false-positive on '24/7' support", () => {
    const found = detectFabricatedSocialProof(
      ad({ primary_text_breakdown: [{ slot: "PROOF", text: "Backed by 24/7 support.", source: null }, { slot: "ASK", text: "Shop now.", source: null }] }),
    );
    // "backed by" is a popularity trigger, so isolate: a plain 24/7 with no
    // popularity verb must not flag.
    const plain = detectFabricatedSocialProof(
      ad({ primary_text_breakdown: [{ slot: "PROOF", text: "Help is there 24/7.", source: null }, { slot: "ASK", text: "Shop now.", source: null }] }),
    );
    expect(plain).toEqual([]);
    // sanity: the "backed by" phrasing IS caught
    expect(found.length).toBeGreaterThan(0);
  });

  it("flags a social-proof headline when no review is cited anywhere", () => {
    const found = detectFabricatedSocialProof(ad({ headline: "10/10 from pet parents who hate ugly pads" }));
    expect(found.some((f) => f.location === "headline")).toBe(true);
  });

  it("allows a social-proof headline when a review-sourced slot exists", () => {
    const found = detectFabricatedSocialProof(
      ad({
        headline: "Rated #1 by pet parents",
        primary_text_breakdown: [
          { slot: "HOOK", text: "Your pad is an eyesore.", source: null },
          { slot: "PROOF", text: "Buyers keep saying it disappears into the room.", source: "review:r9" },
          { slot: "ASK", text: "See it.", source: null },
        ],
      }),
    );
    expect(found.some((f) => f.location === "headline")).toBe(false);
  });
});

describe("fabricationCorrections", () => {
  it("maps findings to { text, reason } correction entries", () => {
    const corrections = fabricationCorrections([
      { location: "headline", text: "10/10 from pet parents", kind: "rating" },
    ]);
    expect(corrections).toHaveLength(1);
    expect(corrections[0].text).toBe("10/10 from pet parents");
    expect(corrections[0].reason).toMatch(/rating/);
  });
});
