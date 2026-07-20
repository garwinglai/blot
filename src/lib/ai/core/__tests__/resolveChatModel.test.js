import { describe, it, expect } from "vitest";
import { resolveChatModel } from "../resolveChatModel";
import { MODELS } from "../modelRegistry";

// These assert the ROUTING CONTRACT (which tier a turn lands on), not a literal
// model id. Hardcoding ids meant every model swap broke the suite for no real
// reason — and worse, a swap to an UNREGISTERED id would still pass.
const tierOf = (id) => MODELS[id]?.tier;

describe("resolveChatModel", () => {
  it("routes planning turns to the flagship", () => {
    expect(resolveChatModel({ mode: "plan" })).toBe("claude-sonnet");
  });

  it("routes analysis turns to the strongest reasoning model", () => {
    expect(resolveChatModel({ mode: "analyze" })).toBe("claude-opus");
  });

  it("routes light converse to the fast/cheap tier", () => {
    expect(tierOf(resolveChatModel({ mode: "converse" }))).toBe("fast");
  });

  it("bumps converse to the flagship when extended thinking is needed", () => {
    expect(resolveChatModel({ mode: "converse", needsExtendedThinking: true })).toBe("claude-sonnet");
  });

  it("defaults unknown/empty mode to the fast tier", () => {
    expect(tierOf(resolveChatModel({ mode: undefined }))).toBe("fast");
    expect(tierOf(resolveChatModel({}))).toBe("fast");
  });

  it("only ever returns ids that exist in the model registry", () => {
    const modes = ["plan", "analyze", "converse", undefined, "nonsense"];
    for (const mode of modes) {
      for (const needsExtendedThinking of [true, false]) {
        const id = resolveChatModel({ mode, needsExtendedThinking });
        expect(MODELS[id], `${mode}/${needsExtendedThinking} → unregistered "${id}"`).toBeTruthy();
      }
    }
  });
});
