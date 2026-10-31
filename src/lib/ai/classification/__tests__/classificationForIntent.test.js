import { describe, it, expect } from "vitest";
import { readFileSync } from "fs";
import { join } from "path";
import { classificationForIntent } from "../classifyMode";
import { MODES } from "../modeConstants";

describe("classificationForIntent", () => {
  it("names the mode a button's own intent stands for", () => {
    expect(classificationForIntent("campaign").mode).toBe(MODES.PLAN);
    expect(classificationForIntent("creative").mode).toBe(MODES.CONVERSE);
  });

  it("has nothing to say about anything else", () => {
    expect(classificationForIntent(null)).toBeNull();
    expect(classificationForIntent("analyze")).toBeNull();
    expect(classificationForIntent("anything")).toBeNull();
  });

  // ⚠️ NO MODEL GUESSES A MODE BEFORE THE TURN (step 5, 2026-10-31). Blot reads the message itself.
  it("is all that is left of the classifier", () => {
    const src = readFileSync(join(process.cwd(), "src/lib/ai/classification/classifyMode.js"), "utf8");
    expect(src).not.toMatch(/generateObject|generateText|CLASSIFIER_PROMPT/);
    const route = readFileSync(join(process.cwd(), "src/app/api/chat/stream/route.js"), "utf8");
    expect(route).not.toMatch(/classifyMode\(/);
  });
});
