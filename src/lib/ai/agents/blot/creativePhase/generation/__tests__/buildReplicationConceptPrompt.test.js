import { describe, it, expect } from "vitest";
import { buildReplicationConceptPrompt, replicationConceptSchema } from "../generateReplicationConcept";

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

/**
 * ⚠️ THE SCHEMA HAS TO ALLOW WHAT THE PROMPT ASKS FOR.
 *
 * The scene cap was 600 characters — roughly 90 words — while the prompt orders the
 * model to NAME the composition, framing, camera angle, lighting, palette, mood AND
 * the staging. The model wrote the paragraph it was asked for, the schema rejected it,
 * every model in the chain failed identically, and the call returned null. In the build
 * that degraded silently to the bare rails; in the picture beat it surfaced to the
 * owner as "the scene draft hit a snag" on the one ad they'd chosen a reference for.
 *
 * A limit that contradicts an instruction makes the output the casualty.
 */
describe("replicationConceptSchema", () => {
  const attributes = ["composition", "framing", "lighting", "palette", "mood"];

  it("accepts a scene that actually names everything the prompt demands", () => {
    // One concrete sentence per attribute — the honest minimum for that instruction.
    const scene = attributes
      .map((a) => `The ${a} mirrors the reference closely, described concretely enough for an image model to hit it without guessing at the intent.`)
      .join(" ");
    expect(scene.length).toBeGreaterThan(600);
    expect(() => replicationConceptSchema.parse({
      visual_reasoning: "read the reference, then planned the staging around it",
      scene,
    })).not.toThrow();
  });

  it("still rejects a one-liner that names nothing", () => {
    expect(() => replicationConceptSchema.parse({
      visual_reasoning: "read the reference, then planned the staging around it",
      scene: "same vibe",
    })).toThrow();
  });
});
