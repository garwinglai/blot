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
