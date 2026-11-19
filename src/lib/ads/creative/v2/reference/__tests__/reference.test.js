/**
 * An ad the owner gives to build from (migration item 4, owner call 2026-10-03): "exact" keeps the
 * layout and look with their words and product; "like" keeps the structure and feel and changes
 * what is in it. The reference's own words never carry over.
 */
import { describe, it, expect } from "vitest";
import { referenceBlock, copiesReference, SCREEN_LINE } from "../referenceBrief";
import { adWriterPrompt } from "../../writeAdIdeas";
import { aspectFor } from "@/lib/ai/agents/blot/imageTools/replicateAd";

const read = { kind: "product hero", layout: "Huge serif line top, product centered, price small bottom", look: "Black ground, cream type", photo: "Close, low angle, hard side light", words: ["Glow like you mean it.", "$38"] };

describe("the writer's brief", () => {
  it("names the mode and the reference's facts, and keeps its words out", () => {
    const exact = referenceBlock({ mode: "exact", read });
    expect(exact).toMatch(/^\[THE AD TO FOLLOW\]/);
    expect(exact).toMatch(/Layout: Huge serif line top/);
    expect(exact).toMatch(/exactly like this ad: the same kind of ad, the same layout and look/);
    expect(exact).toMatch(/belong to someone else and never appear/);
    expect(referenceBlock({ mode: "like", read })).toMatch(/change what is in it: the picture shows this business's own product, work or result/);
    // Its shot, never its scene (dogfood 2026-11-19).
    expect(exact).toMatch(/what the picture shows is its own product, its work or the result its buyer gets/);
    expect(exact).toMatch(/Its people, place and objects, its words/);
    // Only what may be copied is read: never who or what is in it (dogfood 2026-11-19).
    expect(exact).toMatch(/How its photograph is shot: Close, low angle/);
    expect(exact).not.toMatch(/Shows:/);
    expect(referenceBlock(null)).toBeNull();
  });

  it("reaches the writer, with a screenshot line when there is one", () => {
    const prompt = adWriterPrompt({ kind: "chat", research: { sections: {} }, reference: { mode: "like", read }, screen: true });
    expect(prompt).toContain("[THE AD TO FOLLOW]");
    expect(prompt).toContain(SCREEN_LINE);
  });

  it("sends back an idea that sets the reference's own words", () => {
    expect(copiesReference([{ on_image_words: "Glow like you mean it" }], read)[0]).toMatch(/reference ad's own words/);
    expect(copiesReference([{ on_image_words: "Wool. Not plastic." }], read)).toEqual([]);
    expect(copiesReference([{ on_image_words: "Glow like you mean it" }], null)).toEqual([]);
  });
});

describe("the drawing step", () => {
  it("draws in the still shape nearest the reference's", () => {
    expect(aspectFor("1:1")).toBe("1:1");
    expect(aspectFor("16:9")).toBe("1:1");
    expect(aspectFor("9:16")).toBe("4:5");
    expect(aspectFor(null)).toBe("4:5");
  });

  it("has the writer place the owner's screenshot as the one screen, never retold", () => {
    expect(SCREEN_LINE).toMatch(/The image model receives it/);
    expect(SCREEN_LINE).toMatch(/shown exactly as it is/);
    expect(SCREEN_LINE).toMatch(/Never describe what is on that screen in your own words/);
  });

  it("asks for sizes in words when following a reference", () => {
    expect(referenceBlock({ mode: "like", read })).toMatch(/never in numbers/);
  });
});

describe("a picture laid out like a reference (trial 2026-10-03)", () => {
  it("reads only the prompt's quoted words as what the ad says, so a share of the frame is not a number", async () => {
    const { checkV2Concepts } = await import("@/lib/ads/campaignFlow/strategy/checkAdCopy");
    const concept = (image_prompt, hook = "Your campaigns, reviewed by 9am.") => ({ id: "1", hook, design: { picture: "p", image_prompt }, draft: { headline: "h", primary_text: "p", description: "d", cta: "SIGN_UP" } });
    expect(checkV2Concepts([concept("Bottom 45% of the frame: stacked cards.")], { sections: {} }).join(" ")).not.toMatch(/45%/);
    expect(checkV2Concepts([concept('A pill reads "Increase 45%".')], { sections: {} }).join(" ")).toMatch(/45%/);
    expect(checkV2Concepts([concept('A two-line hero headline in very large, heavy navy rounded sans-serif reading "Your campaigns, reviewed by 9am." Cards below.')], { sections: {} }).join(" ")).not.toMatch(/already says it/);
  });
});
