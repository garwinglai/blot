/**
 * What a chat ad's writer reads: the business profile (the same one creativeEval grades) and the
 * ads already made, so a new ad is a new bet.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("@/services/analysis/creativeLedger", () => ({ fetchCreativeLedger: vi.fn() }));
vi.mock("@/lib/ads/campaignFlow/research/researchReaders", () => ({ defaultReaders: {} }));

const { alreadyMadeLines, chatAdSummary, adsAlreadyMade } = await import("../adsAlreadyMade");
const { buildAdProfile } = await import("../adProfile");
const { renderAdWriterBrief } = await import("@/lib/ads/campaignFlow/prompt/phaseBrief");

describe("what a live campaign already tested", () => {
  it("lists the campaign's history as lines, never ids", () => {
    const lines = alreadyMadeLines([{ angle: "Price", hook: "Half the cost", pushed: true, ad_id: "123" }, { angle: "Speed", headline: "Done by 9", pushed: false }]);
    expect(lines).toEqual(['- Price: "Half the cost"', '- Speed: "Done by 9" (never ran)']);
    expect(lines.join(" ")).not.toMatch(/123/);
  });

  it("reads nothing outside a live campaign: plain chat is free creation", async () => {
    expect(await adsAlreadyMade({ supabase: {}, userId: "u" })).toEqual([]);
  });

  it("names a chat ad by its argument and its words", () => {
    expect(chatAdSummary({ argument: "Time saved", on_image_words: "Done by 9" })).toBe('Time saved. On the image: "Done by 9"');
    expect(chatAdSummary({ argument: "Quiet", on_image_words: "" })).toBe("Quiet");
  });
});

describe("the chat briefs", () => {
  it("on a live campaign, puts what it tested before the ask and asks for a different bet", () => {
    const brief = renderAdWriterBrief("chat", { count: 1, alreadyMade: ['- Price: "Half the cost"'] });
    expect(brief.indexOf("WHAT THIS CAMPAIGN HAS ALREADY TESTED")).toBeLessThan(brief.indexOf("Make one ad"));
    expect(brief).toMatch(/a different bet from everything this campaign has tested/);
  });

  it("in plain chat, asks for the ads with no history, and carries what the results say when there are any", () => {
    const brief = renderAdWriterBrief("chat", { count: 3, resultsSay: "price ads are tiring" });
    expect(brief).toMatch(/Make 3 ads\./);
    expect(brief).toMatch(/WHAT THE RESULTS SAY: price ads are tiring/);
    expect(brief).not.toMatch(/ALREADY TESTED/);
  });

  it("offers a range of ideas to pick from", () => {
    const brief = renderAdWriterBrief("ideas", { count: 3 });
    expect(brief).toMatch(/Offer 3, each a different angle/);
    expect(brief).toMatch(/different kind of picture/);
  });
});

describe("the profile", () => {
  it("reads the product, the facts and the past ads, and never the page", async () => {
    const readers = {
      loadProduct: vi.fn().mockResolvedValue({ id: "p1", title: "Pad", price_cents: 4900 }),
      loadFacts: vi.fn().mockResolvedValue([]),
      loadPriorKnowledge: vi.fn().mockResolvedValue({ campaign_count: 2, last_run_date: "2026-09-01", creative: { proven: ["Price"] }, economics: { cpa: 1 } }),
    };
    const r = await buildAdProfile({ supabase: {}, userId: "u", brandKit: { business_id: "b", business_name: "Acme" }, productId: "p1", readers });
    expect(r.sections.product.title).toBe("Pad");
    expect(r.sections.history).toEqual({ campaign_count: 2, last_run_date: "2026-09-01", creative: { proven: ["Price"] } });
    expect(r.sections.page).toBeUndefined();
  });

  it("works for a business with no product", async () => {
    const readers = { loadProduct: vi.fn(), loadFacts: vi.fn().mockResolvedValue([]), loadPriorKnowledge: vi.fn() };
    const r = await buildAdProfile({ supabase: {}, userId: "u", brandKit: { business_id: "b" }, readers });
    expect(r.sections.product).toBeNull();
    expect(readers.loadProduct).not.toHaveBeenCalled();
  });
});
