import { describe, it, expect } from "vitest";
import { theirWords } from "@/lib/ads/creative/v3/askedWords";
import { withOwnerPicture } from "../ownerPicture";

const said = "for 2, i want a split screen so left sdie says Ai that runs your meta ads. Just chat with it. On the right side I want a collage of ad generatted creatives of a product.";

describe("a described picture", () => {
  it("keeps words for the image only when they are the owner's, case aside", () => {
    expect(theirWords("AI that runs your Meta ads. Just chat with it.", said)).toBe("AI that runs your Meta ads. Just chat with it.");
    expect(theirWords("Your AI media buyer", said)).toBe(null);
    expect(theirWords(null, said)).toBe(null);
    // Their typos fixed, their words kept.
    const typed = "Left side that says AI that your run your meta ads in a chatinput box.";
    expect(theirWords("AI that runs your Meta ads", typed)).toBe("AI that runs your Meta ads");
    expect(theirWords("Your AI media buyer, on call", typed)).toBe(null);
  });

  it("draws a concept as the ad its owner described, keeping the concept's copy (owner call 2026-10-11)", () => {
    const concept = { id: "o1", hook: "Chat with it like your media buyer", draft: { headline: "h" }, design: { picture: "x", image_prompt: "x" } };
    const drawn = { hook: "Ai that runs your meta ads. Just chat with it.", image_prompt: "A split screen...", picture: "A split screen." };
    const out = withOwnerPicture(concept, said, drawn);
    expect(out.hook).toBe(drawn.hook);
    expect(out.draft).toEqual(concept.draft);
    expect(out.design).toMatchObject({ image_prompt: drawn.image_prompt, owner_described: true });
    // Unwritten, their words are the picture with no prompt yet, so the build writes it; the concept keeps its line.
    const unwritten = withOwnerPicture(concept, said);
    expect(unwritten).toMatchObject({ hook: concept.hook, design: { picture: said, owner_described: true } });
    expect(unwritten.design.image_prompt).toBeUndefined();
  });
});
