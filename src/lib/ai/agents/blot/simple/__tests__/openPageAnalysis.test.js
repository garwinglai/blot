/**
 * open_page_analysis — chat hands over the job instead of doing it.
 *
 * ⚠️ THE DIVISION THIS PINS. A campaign build reads the page ITSELF, because nobody asked for a page
 * read — they asked for a campaign, and the check belongs inside it. When the owner asks Blot
 * directly, the answer is the panel: a full read is fourteen screenshots, a speed measurement and a
 * vision call, and in chat all of it collapses to a paragraph with no report left behind.
 *
 * So this tool costs nothing to call. Anything here that fetches, scrapes or reasons is a bug.
 */
import { describe, it, expect } from "vitest";
import { createOpenPageAnalysisTool } from "../openPageAnalysis";

const PRODUCT_PAGE = "https://www.nomohaus.com/products/the-ellie-pad";
const HOMEPAGE = "https://nomohaus.com";

const run = (args = {}, ctx = {}) => createOpenPageAnalysisTool(ctx).execute(args);

describe("which page the button opens on", () => {
  it("takes the address the owner named", async () => {
    const r = await run({ url: PRODUCT_PAGE });
    expect(r.ok).toBe(true);
    expect(r.page_analysis_offer.url).toBe(PRODUCT_PAGE);
  });

  // "Analyze my landing page" with no address means the page these ads point at. Resolved from the
  // plan rather than asked for, because they have already told us.
  it("falls back to the page this campaign points at", async () => {
    const r = await run({}, { plan: { plan_data: { product_focus: { landing_url: PRODUCT_PAGE } } } });
    expect(r.page_analysis_offer.url).toBe(PRODUCT_PAGE);
  });

  /**
   * ⚠️ THE BRAND KIT'S KEY IS website_url. The expression this replaced read `brandKit?.url`, which
   * exists nowhere, and was null on every plan ever built — see resolveBusinessHomepage.
   */
  it("falls back to their website, read from the brand kit's real key", async () => {
    const r = await run({}, { brandKit: { website_url: HOMEPAGE } });
    expect(r.page_analysis_offer.url).toBe(HOMEPAGE);
  });

  it("prefers a named address over both fallbacks", async () => {
    const r = await run(
      { url: PRODUCT_PAGE },
      { plan: { plan_data: { product_focus: { landing_url: "https://other.example" } } }, brandKit: { website_url: HOMEPAGE } },
    );
    expect(r.page_analysis_offer.url).toBe(PRODUCT_PAGE);
  });

  it("normalizes a bare domain rather than rejecting it", async () => {
    const r = await run({ url: "nomohaus.com" });
    expect(r.page_analysis_offer.url).toBe("https://nomohaus.com");
  });
});

describe("when there is nothing to open", () => {
  // A button onto an empty form leaves the owner working out what it wants. Asking is the honest
  // move, and the tool says so rather than raising a card with no address.
  it("raises no card and asks for the link instead", async () => {
    const r = await run({});
    expect(r.ok).toBe(false);
    expect(r.page_analysis_offer).toBeUndefined();
    expect(r.reason).toMatch(/ask the owner/i);
  });

  it("refuses a destination that is not a web address", async () => {
    const r = await run({ url: "myapp://deeplink" });
    expect(r.ok).toBe(false);
    expect(r.page_analysis_offer).toBeUndefined();
  });
});

describe("what Blot is told to do with it", () => {
  const noted = () => run({ url: PRODUCT_PAGE });

  it("tells them to run it there and bring questions back here", async () => {
    const { note } = await noted();
    expect(note).toMatch(/press it/i);
    expect(note).toMatch(/ask you/i);
  });

  // ⚠️ THE ONE FAILURE THIS TOOL COULD CAUSE. Blot has not opened the page, so any description of
  // it would be invention — and it would arrive one line above a button promising a real read.
  it("forbids describing a page it has not looked at", async () => {
    const { note } = await noted();
    expect(note).toMatch(/not looked at it/i);
  });
});
