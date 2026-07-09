import { describe, it, expect } from "vitest";
import { buildVisualConceptPrompt } from "../buildVisualConceptPrompt";

const baseAngle = {
  label: "Won't leak on your floors",
  buyer_reason: "fear of a pad soaking through onto hardwood",
  angle_strategy: "pain",
  awareness_level: "problem_aware",
};

const baseCtx = {
  business: { industry: "Pet supplies", target_audience: "pet parents with hardwood floors" },
  brand: { value_props: ["leak-proof core", "machine washable"] },
};

const product = { title: "Reusable pee pad", description: "A washable pad with a leak-proof backing." };

describe("buildVisualConceptPrompt", () => {
  it("grounds the scene in the angle's strategy, not just the label", () => {
    const p = buildVisualConceptPrompt({ creativeCtx: baseCtx, angle: baseAngle, product });
    expect(p).toContain("Won't leak on your floors");
    expect(p).toContain("fear of a pad soaking through onto hardwood"); // buyer_reason
    expect(p).toContain("Motivation lever: pain —"); // angle_strategy + guidance
    expect(p).toContain("problem_aware"); // awareness
  });

  it("includes product + audience grounding", () => {
    const p = buildVisualConceptPrompt({ creativeCtx: baseCtx, angle: baseAngle, product });
    expect(p).toContain("Reusable pee pad");
    expect(p).toContain("pet parents with hardwood floors");
    expect(p).toContain("leak-proof core");
  });

  it("folds in an explicit user hint and a style overlay when present", () => {
    const p = buildVisualConceptPrompt({
      creativeCtx: baseCtx,
      angle: baseAngle,
      product,
      userHint: "in a bright modern living room",
      styleNote: "warm natural light",
    });
    expect(p).toContain("in a bright modern living room");
    expect(p).toContain("warm natural light");
  });

  it("omits hint/style lines when not provided, and never asks for in-image text", () => {
    const p = buildVisualConceptPrompt({ creativeCtx: baseCtx, angle: baseAngle, product });
    expect(p).not.toContain("The user specifically asked for");
    expect(p).not.toContain("consistent look across");
    expect(p).toContain("No text, headlines, captions, logos"); // hard rule present
  });

  it("pushes for a real ad concept, not a beauty shot + caption", () => {
    const p = buildVisualConceptPrompt({ creativeCtx: baseCtx, angle: baseAngle, product });
    expect(p).toContain("AD CONCEPT");
    // The anti-beauty-shot principle, phrased in both the full and lean variants.
    expect(p).toMatch(/Litmus test/i);
    expect(p).toContain("CONTRAST"); // at least one named ad technique
    // It must tell the model the image argues the angle without on-image text.
    expect(p).toMatch(/argue the angle on its own/i);
  });

  it("tells the art director to study the attached photo when one is provided", () => {
    const p = buildVisualConceptPrompt({ creativeCtx: baseCtx, angle: baseAngle, product, hasProductImage: true });
    expect(p).toContain("attached below");
    expect(p).toMatch(/STUDY it first/);
    // Still must not ask it to describe the product's own appearance.
    expect(p).toContain("Don't restate how it looks");
  });

  it("omits the study-the-photo line when no image is attached (default)", () => {
    const p = buildVisualConceptPrompt({ creativeCtx: baseCtx, angle: baseAngle, product });
    expect(p).not.toContain("attached below");
    expect(p).not.toContain("STUDY it first");
  });

  it("does not throw on a sparse angle/context", () => {
    const p = buildVisualConceptPrompt({ angle: { label: "Just the basics" } });
    expect(p).toContain("Just the basics");
    expect(typeof p).toBe("string");
  });

  it("reframes the image goal to a traffic objective (earn the click, not the purchase)", () => {
    const p = buildVisualConceptPrompt({
      creativeCtx: { ...baseCtx, plan: { objective: "TRAFFIC" } },
      angle: baseAngle,
      product,
    });
    expect(p).toContain("this is a Traffic campaign");
    expect(p).toMatch(/a traffic image earns the click/i);
  });

  it("defaults to a Sales posture when the plan has no objective", () => {
    const p = buildVisualConceptPrompt({ creativeCtx: baseCtx, angle: baseAngle, product });
    expect(p).toContain("this is a Sales campaign");
  });
});
