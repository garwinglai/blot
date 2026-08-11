import { describe, it, expect } from "vitest";
import { buildReplicationConceptPrompt } from "../generateReplicationConcept";

const angle = {
  label: "Won't leak on your floors",
  buyer_reason: "fear of a pad soaking through onto hardwood",
  angle_strategy: "pain",
};
const ctx = {
  business: { industry: "Pet supplies", target_audience: "pet parents with hardwood floors" },
};
const product = { title: "Reusable pee pad", description: "A washable pad with a leak-proof backing." };

describe("buildReplicationConceptPrompt", () => {
  it("tells the art director to take the look but not the content of the reference", () => {
    const p = buildReplicationConceptPrompt({ creativeCtx: ctx, angle, product });
    expect(p).toMatch(/TAKE its style/);
    expect(p).toMatch(/DO NOT take its content/);
    expect(p.toLowerCase()).toContain("logos");
  });

  it("keeps the product as the locked hero, staging only", () => {
    const p = buildReplicationConceptPrompt({ creativeCtx: ctx, angle, product });
    expect(p.toLowerCase()).toContain("hero");
    expect(p).toMatch(/don't describe how it looks|describe how it's STAGED/);
    expect(p).toContain("Reusable pee pad");
  });

  it("grounds the recreation in the angle so it serves the reason to buy", () => {
    const p = buildReplicationConceptPrompt({ creativeCtx: ctx, angle, product });
    expect(p).toContain("Won't leak on your floors");
    expect(p).toContain("fear of a pad soaking through onto hardwood");
    expect(p).toContain("Motivation lever: pain —");
  });

  it("forbids in-image text and does not throw on a sparse angle", () => {
    const p = buildReplicationConceptPrompt({ angle: { label: "Just the basics" } });
    expect(p).toContain("Just the basics");
    expect(p).toMatch(/No text, headlines/);
    expect(typeof p).toBe("string");
  });
});

/**
 * With no product photo attached, this prompt used to assert "Two images are attached
 * below... then the PRODUCT (the hero that must appear in the new ad). STUDY BOTH"
 * and "The attached product is the hero" — pointing the model at an image that was
 * never sent. That is how a SaaS concept came back describing a made-up object.
 */
describe("buildReplicationConceptPrompt with no product photo", () => {
  const productless = () =>
    buildReplicationConceptPrompt({ creativeCtx: ctx, angle, product: null, hasProductPhoto: false });

  it("says one image is attached, not two", () => {
    const p = productless();
    expect(p).toMatch(/ONE image is attached/i);
    expect(p).not.toMatch(/Two images are attached/i);
    expect(p).not.toMatch(/STUDY BOTH/);
  });

  it("never claims an attached product is the hero", () => {
    const p = productless();
    expect(p).not.toMatch(/The attached product is the hero/i);
    expect(p).not.toMatch(/its real appearance is locked from its photo/i);
  });

  it("says what fills the hero area instead, concretely", () => {
    const p = productless();
    expect(p).toMatch(/What fills the hero area instead/i);
    expect(p).toMatch(/panel, card, or conversation/i);
    expect(p).toMatch(/read on a phone/i);
  });

  it("still takes the reference's look and still serves the angle", () => {
    const p = productless();
    expect(p).toMatch(/TAKE its style/);
    expect(p).toMatch(/DO NOT take its content/);
    expect(p).toContain("Won't leak on your floors");
  });

  it("keeps the with-photo wording untouched by default", () => {
    const p = buildReplicationConceptPrompt({ creativeCtx: ctx, angle, product });
    expect(p).toMatch(/Two images are attached/i);
    expect(p).toMatch(/The attached product is the hero/i);
  });
});
