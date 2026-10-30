import { describe, it, expect } from "vitest";
import { suggestedAnswer } from "../ReportQuestionItem";

const money = (cents) => `$${(cents / 100).toFixed(2)}`;

describe("suggestedAnswer", () => {
  it("writes Blot's recommended goal the way the owner would type it, in their currency", () => {
    expect(suggestedAnswer(38, "dollars", money)).toBe("$38.00");
  });
  it("reads a ratio as a percent whether it came as 0.25 or 25", () => {
    expect(suggestedAnswer(0.25, "ratio", money)).toBe("25%");
    expect(suggestedAnswer(25, "ratio", money)).toBe("25%");
  });
  it("leaves the box empty when Blot made no suggestion", () => {
    expect(suggestedAnswer(0, "dollars", money)).toBe("");
    expect(suggestedAnswer(undefined, "dollars", money)).toBe("");
  });
});
