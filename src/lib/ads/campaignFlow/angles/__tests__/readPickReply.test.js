import { describe, it, expect } from "vitest";
import { readPickReply, ideaConcepts } from "../menuPicks";

const concepts = [{ id: "1a" }, { id: "2b" }, { id: "3a" }];

describe("readPickReply", () => {
  it("reads the Generate button as the ids, with no picture question", () => {
    expect(readPickReply("Generate 1a and 2b", concepts)).toEqual({ ids: ["1a", "2b"], ideas: [], pictures: false });
  });

  it("reads the pictures sentence and the owner's own ideas", () => {
    const said = "Use 1a, 2b and 1 idea of my own:\n- founder on camera\nI have pictures in mind for these.";
    expect(readPickReply(said, concepts)).toEqual({ ids: ["1a", "2b"], ideas: ["founder on camera"], pictures: true });
  });

  it("still reads the older Run reply as a picture question", () => {
    expect(readPickReply("Run 3a", concepts)).toEqual({ ids: ["3a"], ideas: [], pictures: true });
  });

  it("takes a pick made only of their own ideas", () => {
    expect(readPickReply("Generate 2 ideas of my own:\n- a\n- b", concepts)).toEqual({ ids: [], ideas: ["a", "b"], pictures: false });
  });

  // Owner call 2026-09-29: plain numbers. "2 ideas of my own" is a count, never concept 2.
  it("reads plain-number ids, and never mistakes the ideas count for one", () => {
    const numbered = [{ id: "1" }, { id: "2" }, { id: "3" }];
    expect(readPickReply("Generate 1 and 3, plus 2 ideas of my own:\n- a\n- b", numbered)).toEqual({ ids: ["1", "3"], ideas: ["a", "b"], pictures: false });
    expect(readPickReply("Generate 4", numbered)).toBeNull();
  });

  it("leaves anything else to the model", () => {
    expect(readPickReply("Generate 1a but make it red", concepts)).toBeNull();
    expect(readPickReply("Generate 9z", concepts)).toBeNull();
    expect(readPickReply("what does 1a mean?", concepts)).toBeNull();
  });
});

describe("ideaConcepts", () => {
  it("keeps only the owner's words and marks them for the build to write up", () => {
    expect(ideaConcepts(["before and after"])[0]).toMatchObject({ id: "o1", idea: "before and after", hook: null, needs_writing: true });
  });
});
