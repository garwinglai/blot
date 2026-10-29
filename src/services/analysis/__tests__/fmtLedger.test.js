/**
 * An answer given in a chat the owner did not open from the card has to find its row, so every
 * open item reaches Blot with its id. Resolved ones do not need it: they are never recorded again.
 */
import { describe, it, expect } from "vitest";
import { fmtLedger } from "../buildCampaignContext";

describe("fmtLedger", () => {
  it("lists each open item with the id record_analysis_outcome takes", () => {
    const text = fmtLedger([{ id: "11111111-2222-3333-4444-555555555555", kind: "question", title: "What share of leads close?", status: "open" }]);
    expect(text).toContain("[question] What share of leads close? (ledgerItemId: 11111111-2222-3333-4444-555555555555)");
  });

  it("leaves the id off answered items", () => {
    const text = fmtLedger([{ id: "abc", kind: "question", title: "Close rate", status: "answered", answer_text: "25%" }]);
    expect(text).toContain("Close rate → 25%");
    expect(text).not.toContain("abc");
  });
});
