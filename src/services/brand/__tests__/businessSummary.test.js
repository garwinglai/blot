import { describe, it, expect } from "vitest";
import { formatBusinessContext } from "../businessContext";

const kit = { business_name: "Blot", business_description: "An AI media buyer for Meta ads.", website_url: "https://blot.dev" };
const rows = [{ kind: "how_it_works", text: "One photo becomes 20 ads in 10 minutes.", source: "owner" }, { kind: "customer_words", text: "We got rejected by every agency.", source: "review" }];

// Owner call 2026-10-31: plain chat's angles were the facts said back, so it thinks with a summary.
describe("plain chat's business summary", () => {
  it("keeps who the business is and drops the fact lists", () => {
    const full = formatBusinessContext(kit, rows);
    const summary = formatBusinessContext(kit, rows, { summary: true });
    expect(summary).toContain("Blot");
    expect(summary).not.toMatch(/20 ads in 10 minutes|rejected by every agency/);
    expect(summary.length).toBeLessThan(full.length);
  });
});
