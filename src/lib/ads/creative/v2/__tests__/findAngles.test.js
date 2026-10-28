import { describe, it, expect } from "vitest";
import { anglesPrompt, anglesBlock, anglesSchema } from "../findAngles";
import { adWriterPrompt } from "../writeAdIdeas";

const research = {
  sections: {
    brand: { business: { name: "Harbor", industry: "Remodeling", description: "Kitchen remodels in Austin." }, buyer: { who: "Austin homeowners" } },
    product: { found: true, title: "Kitchen remodel", price_display: "$40,000" },
    facts: { count: 2, how_it_works: ["One crew does the whole job"], brand_words: ["One crew. One price. Done in weeks."] },
  },
};

describe("angles found before the facts are read (2026-10-26)", () => {
  it("knows the business, the product and the buyer, but never the Business Context lists", () => {
    const prompt = anglesPrompt({ research, count: 6, resultsSay: "the price ad won", alreadyMade: ["- Fixed price"] });
    expect(prompt).toContain("Harbor (Remodeling)");
    expect(prompt).toContain("Kitchen remodel, $40,000");
    expect(prompt).toContain("Austin homeowners");
    expect(prompt).toContain("the price ad won");
    expect(prompt).toContain("- Fixed price");
    expect(prompt).not.toContain("One crew");
  });

  it("hands the writer the angles in order, after its brief", () => {
    const found = { buyer_read: "b", angles: [{ angle: "Host the holidays", moment: "December" }, { angle: "No project managing", moment: "week two" }] };
    expect(anglesBlock(found)).toContain("1. Host the holidays (December)\n2. No project managing (week two)");
    expect(anglesBlock(null)).toBeNull();
    const prompt = adWriterPrompt({ kind: "chat", research, angles: found });
    expect(prompt.indexOf("THE ANGLES")).toBeGreaterThan(prompt.indexOf("One crew"));
    expect(adWriterPrompt({ kind: "chat", research })).not.toContain("THE ANGLES");
  });

  it("asks for exactly the ads the set needs", () => {
    expect(anglesSchema(3).safeParse({ buyer_read: "b", angles: [{ angle: "a", moment: "m" }] }).success).toBe(false);
  });
});
