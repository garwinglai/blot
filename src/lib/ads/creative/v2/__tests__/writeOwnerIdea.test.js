import { describe, it, expect, vi } from "vitest";

const ad = {
  who: "Founders", feel: "I live in Ads Manager", awareness: "problem_aware", argument: "Runs your ads by chat", why: "Saves the evenings",
  format: "chat demo", why_it_stops: "It is the product doing its job", picture: "A phone chat where the founder asks for a campaign.",
  on_image_words: "Just ask.", render: "designed", photo: null, headline: "Your Meta ads, by chat", primary_text: "Ask for a campaign. Blot drafts it, you approve.",
  description: "You approve every move", cta: "SIGN_UP", kind: "product_demo", hook_type: "how_to", offer: "none",
};
const call = vi.fn(async () => ({ object: { ad } }));
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: (...args) => call(...args) }));

describe("the owner's own idea", () => {
  it("is written up whole, on their words, and keeps their idea as its angle", async () => {
    const { writeOwnerIdeas, ownerIdeaBrief } = await import("../writeOwnerIdea");
    expect(ownerIdeaBrief("Ai that runs your meta ads via chat")).toContain('"Ai that runs your meta ads via chat"');
    const seed = { id: "o1", angle: null, hook: null, idea: "Ai that runs your meta ads via chat", tags: null, angle_index: 99, from_owner: true, needs_writing: true };
    const [c] = await writeOwnerIdeas([seed], { research: { sections: {} } });
    expect(c.needs_writing).toBe(false);
    expect(c.angle).toBe("Ai that runs your meta ads via chat");
    expect(c.design.picture).toContain("phone chat");
    expect(c.draft.headline).toBe("Your Meta ads, by chat");
    expect(c.hook).toBe("Just ask.");
  });

  it("falls back to the seed when the write fails", async () => {
    call.mockRejectedValueOnce(new Error("down"));
    const { writeOwnerIdeas } = await import("../writeOwnerIdea");
    const seed = { id: "o1", idea: "x", needs_writing: true };
    expect((await writeOwnerIdeas([seed], { research: { sections: {} } }))[0]).toBe(seed);
  });
});
