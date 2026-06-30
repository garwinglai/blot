import { describe, it, expect } from "vitest";
import { resolveChatModel } from "../resolveChatModel";

describe("resolveChatModel", () => {
  it("routes planning turns to the flagship", () => {
    expect(resolveChatModel({ mode: "plan" })).toBe("claude-sonnet");
  });

  it("routes analysis turns to the strongest reasoning model", () => {
    expect(resolveChatModel({ mode: "analyze" })).toBe("claude-opus");
  });

  it("routes light converse to the fast/cheap tier", () => {
    expect(resolveChatModel({ mode: "converse" })).toBe("gemini-2.5-flash");
  });

  it("bumps converse to the flagship when extended thinking is needed", () => {
    expect(resolveChatModel({ mode: "converse", needsExtendedThinking: true })).toBe("claude-sonnet");
  });

  it("defaults unknown/empty mode to the fast tier", () => {
    expect(resolveChatModel({ mode: undefined })).toBe("gemini-2.5-flash");
    expect(resolveChatModel({})).toBe("gemini-2.5-flash");
  });

  it("returns ids that exist in the model registry", async () => {
    const { MODELS } = await import("../modelRegistry");
    expect(MODELS["claude-opus"]).toBeTruthy();
    expect(MODELS["claude-sonnet"]).toBeTruthy();
    expect(MODELS["gemini-2.5-flash"]).toBeTruthy();
  });
});
