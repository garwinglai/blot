import { describe, it, expect } from "vitest";
import { describedBrief, describedWriterBrief, lookPrompt } from "../brief";
import { renderAdWriterBrief } from "@/lib/ads/campaignFlow/prompt/phaseBrief";
import { chatAdResult } from "@/lib/ai/agents/blot/imageTools/generateAdSchema";

const research = { sections: {} };
const SAID = "create an ad for me where a child is grab an unreal from a basket for halloween";

describe("an ad the owner described is designed by the one writer, exactly as described", () => {
  it("briefs one ad from their words, with exactly the text they asked for or none", () => {
    expect(describedBrief(SAID, null)).toContain(`"${SAID}"`);
    expect(describedBrief(SAID, null)).toContain("so it carries none");
    expect(describedBrief("left side says AI that runs your Meta ads", "AI that runs your Meta ads")).toContain('exactly: "AI that runs your Meta ads"');
  });

  it("drops the many-ideas brief and the how-many-words line for a described ad", () => {
    const brief = describedWriterBrief(SAID, null);
    expect(brief).toContain("Make that one ad, exactly as they described it");
    expect(brief).not.toContain("each a different bet");
    expect(brief).not.toContain("as many words as its idea needs");
    expect(brief).toContain("makes each whole ad in one go, words included, from image_prompt");
    expect(renderAdWriterBrief("described", { description: SAID, words: null, imageOnly: true })).toContain("THE OWNER ASKED FOR IMAGES");
  });

  it("holds the look to the words a prompt asks for when there are none set", () => {
    expect(lookPrompt({ ad: { image_prompt: SAID, on_image: null }, research, refs: [] })).toContain("only the ones that prompt asks for");
  });

  it("tells the chat to ask whether they want a line on it", () => {
    const made = { ads: [{ entry: { id: "img1" }, idea: { argument: "kid at the porch" }, ad: { hook: null } }], askAfter: "ask about a line" };
    expect(chatAdResult(made).then).toBe("ask about a line");
  });
});
