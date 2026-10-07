import { describe, it, expect, vi } from "vitest";

// The deep site read is an Opus call the owner never asked for: its cost must be recorded
// (comped, like the onboarding brand import), never left unmetered.
const extract = vi.fn(async () => []);
vi.mock("@/lib/ai/agents/brand/extractBusinessFacts", () => ({ extractBusinessFacts: (a) => extract(a) }));
vi.mock("@/services/scraping/firecrawl", () => ({ scrapeMultiplePages: vi.fn(async () => []) }));
vi.mock("../businessFacts", () => ({ addBusinessFacts: vi.fn(async () => 0), setFactsStatus: vi.fn(async () => {}) }));

import { readBusinessFacts } from "../readBusinessFacts";

const supabase = {
  from: () => {
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: {
      business_name: "Acme", source_url: "https://acme.test",
      branding: { scraped_pages: [{ url: "https://acme.test", markdown: "x".repeat(400) }] },
    } }) };
    return q;
  },
};

describe("readBusinessFacts", () => {
  it("meters the read as comped work for this owner", async () => {
    await readBusinessFacts(supabase, { userId: "u1", businessId: "b1" });
    expect(extract).toHaveBeenCalledTimes(1);
    expect(extract.mock.calls[0][0].meter).toMatchObject({ userId: "u1", action: "brand", comped: true });
  });
});
