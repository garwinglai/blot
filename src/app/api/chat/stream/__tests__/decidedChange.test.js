import { describe, it, expect } from "vitest";
import { decidedChangeLines } from "../decidedChange";

describe("decidedChangeLines", () => {
  it("hands chat the card's change and the owner's last say", () => {
    const text = decidedChangeLines({ summary: "Raise the daily budget to $115", budget_cents: 11500 });
    expect(text).toContain("The change your analysis decided (shown on the card): Raise the daily budget to $115");
    expect(text).toContain("11500 in minor units");
    expect(text).toMatch(/owner has the last say/);
  });

  it("leaves a new ad's angle to the owner", () => {
    expect(decidedChangeLines({ summary: "Add a challenger to Broad" }, "refresh_creative")).toMatch(/angle is NOT decided yet/);
    expect(decidedChangeLines({ summary: "Raise it" }, "scale_budget")).not.toMatch(/angle/);
  });

  it("is empty for a card from before cards held their change", () => {
    expect(decidedChangeLines({})).toBe("");
    expect(decidedChangeLines(null)).toBe("");
  });
});
