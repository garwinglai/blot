import { describe, it, expect } from "vitest";
import { setupStatus } from "../renderCampaignTail";

// Yardstick step 5, 2026-10-31: "Nothing is saved yet" right after a save, and Blot took the save back.
describe("the setup line before research runs", () => {
  it("says what a save kept while research waits", () => {
    const line = setupStatus({ setupDraft: { product_id: "p", intake: { daily_budget_cents: 20000 } } });
    expect(line).toMatch(/Saved: a budget of \$200 a day/);
    expect(line).not.toMatch(/Nothing is saved/);
  });

  it("names the product questions research waits on", () => {
    const productCheck = { intake: { daily_budget_cents: 20000, goal: "booked calls" }, gaps: [{ label: "What it is" }] };
    expect(setupStatus({ productCheck })).toMatch(/goal "booked calls".*waits on the product questions: What it is/);
  });

  it("says nothing is saved only when nothing is", () => {
    expect(setupStatus({})).toMatch(/Nothing is saved yet/);
  });
});
