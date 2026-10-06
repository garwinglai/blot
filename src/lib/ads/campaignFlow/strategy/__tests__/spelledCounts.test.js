/** Counts written as words (owner call 2026-10-06): one to four are how people talk, five and up are a claim. */
import { describe, it, expect } from "vitest";
import { checkAdCopy } from "../checkAdCopy";

const research = { sections: { product: { title: "Blot" }, brand: { business: { name: "Blot" } }, facts: [] } };
const ad = (primary_text) => ({ angle: "A", headline: "Blot runs your ads", primary_text, description: "d", design: { picture: "A chat", render: "designed" } });

describe("counts written as words", () => {
  it("leaves three and four alone", () => {
    expect(checkAdCopy([ad("Blot does four jobs in three steps.")], research).join(" ")).not.toMatch(/a count nothing/);
  });
  it("still catches a count the business never gave", () => {
    expect(checkAdCopy([ad("One crew, not five subcontractors.")], research).join(" ")).toMatch(/"five", a count nothing/);
  });
});
