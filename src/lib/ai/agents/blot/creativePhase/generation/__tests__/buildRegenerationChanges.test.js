import { describe, it, expect } from "vitest";
import { buildCopyChange } from "../buildRegenerationChanges";

const box = {
  cta: "GET_OFFER",
  copy: {
    headlines: [{ text: "The pee pad you won't hide" }],
    primary_texts: [{ text: "Your floor deserves better." }],
    descriptions: [],
  },
};

describe("buildCopyChange", () => {
  it("returns a normal change when the redraft is different", () => {
    expect(buildCopyChange(box, "headline", "A pad that hides in plain sight")).toEqual({
      kind: "copy",
      field: "headline",
      current: "The pee pad you won't hide",
      proposed: "A pad that hides in plain sight",
    });
  });

  it("NEVER drops a requested field that came back identical", () => {
    // The bug this guards: a dropped row left the card short of what the user
    // ticked, with nothing on screen saying why.
    const change = buildCopyChange(box, "headline", "  The pee pad you won't hide  ");
    expect(change).not.toBeNull();
    expect(change.unchanged).toBe(true);
    expect(change.reason).toBe("same_as_current");
    expect(change.proposed).toBe("The pee pad you won't hide");
  });

  it("flags a field the generator omitted separately from an identical one", () => {
    for (const missing of [null, undefined, "", "   "]) {
      const change = buildCopyChange(box, "headline", missing);
      expect(change.unchanged).toBe(true);
      expect(change.reason).toBe("not_generated");
    }
  });
});
