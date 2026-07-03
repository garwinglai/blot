import { describe, it, expect } from "vitest";
import { buildJudgePrompt } from "../buildJudgePrompt";

describe("buildJudgePrompt", () => {
  const angle = { label: "Won't leak", hook: "Wake up to dry floors", buyer_reason: "fear of ruined hardwood" };
  const product = { title: "Ellie Pad" };
  const copy = { headlines: [{ text: "Dry floors, every morning" }], primary_texts: [{ text: "No more 6am mopping." }] };

  it("renders the brief (product, angle, hook) and copy so the judge grounds its ruling", () => {
    const p = buildJudgePrompt({ angle, product, copy });
    expect(p).toContain("Ellie Pad");
    expect(p).toContain("Won't leak");
    expect(p).toContain("Wake up to dry floors");
    expect(p).toContain("Dry floors, every morning");
    expect(p).toContain("No more 6am mopping.");
  });

  it("names the two hard gates and marks copy as non-gating", () => {
    const p = buildJudgePrompt({ angle, product, copy });
    expect(p).toContain("product_faithful");
    expect(p).toContain("no_slop");
    expect(p).toMatch(/HARD gate/);
    expect(p).toMatch(/copy is editable/i);
  });

  it("degrades gracefully with no brief or copy", () => {
    const p = buildJudgePrompt({});
    expect(p).toContain("(no brief captured)");
    expect(p).toContain("(no copy captured)");
  });
});
