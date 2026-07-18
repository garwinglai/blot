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

  it("omits hint/style lines when not provided, and lets the art director decide on-image text", () => {
    const p = buildVisualConceptPrompt({ creativeCtx: baseCtx, angle: baseAngle, product });
    expect(p).not.toContain("The user specifically asked for");
    expect(p).not.toContain("consistent look across");
    // On-image text is now the art director's decision (overlay_text), not banned.
    expect(p).toContain("overlay_text");
    expect(p).toMatch(/Words on the image/i);
  });

  it("pushes for a real ad, not a plain product shot, and steers native (not cinematic)", () => {
    const p = buildVisualConceptPrompt({ creativeCtx: baseCtx, angle: baseAngle, product });
    expect(p).toMatch(/real ad, not a plain product shot/i);
    expect(p).toContain("contrast"); // at least one named ad technique
    // Native feed photo, explicitly NOT a movie still.
    expect(p).toMatch(/NATIVE/);
    expect(p).toMatch(/no cinematic color grad/i);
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

  it("reframes the image goal to the campaign objective", () => {
    const p = buildVisualConceptPrompt({
      creativeCtx: { ...baseCtx, plan: { objective: "TRAFFIC" } },
      angle: baseAngle,
      product,
    });
    expect(p).toContain("this is a Traffic campaign");
    expect(p).toContain("The image's job here:");
  });

  it("defaults to a Sales posture when the plan has no objective", () => {
    const p = buildVisualConceptPrompt({ creativeCtx: baseCtx, angle: baseAngle, product });
    expect(p).toContain("this is a Sales campaign");
  });
});
