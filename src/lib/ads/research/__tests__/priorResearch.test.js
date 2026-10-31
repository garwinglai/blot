import { describe, it, expect } from "vitest";
import {
  researchKey,
  collectPriorResearch,
  findPriorResearch,
  summarizePriorResearch,
  renderPriorResearchBlock,
} from "../priorResearch";

const ad = (brand, overrides = {}) => ({
  id: `${brand}-1`,
  page_name: brand,
  ad_creative_bodies: ["Running Meta ads shouldn't take your whole week."],
  ad_creative_link_titles: ["Try it free"],
  ad_delivery_start_time: "2026-05-01T00:00:00.000Z",
  ...overrides,
});

const researchMessage = (results) => ({
  role: "assistant",
  content: "Here's what I found.",
  metadata: { research_results: results },
});

describe("researchKey — a search is the whole param set", () => {
  it("ignores casing and stray whitespace in the keyword", () => {
    expect(researchKey({ search_term: "  AI   Advertising ", media_type: "IMAGE", country: "US" }))
      .toBe(researchKey({ search_term: "ai advertising", media_type: "IMAGE", country: "US" }));
  });

  it("treats a different media type or country as a different search", () => {
    const base = { search_term: "ai advertising", media_type: "IMAGE", country: "US" };
    expect(researchKey({ ...base, media_type: "VIDEO" })).not.toBe(researchKey(base));
    expect(researchKey({ ...base, country: "CA" })).not.toBe(researchKey(base));
  });

  it("defaults a missing media type and country the way the tool does", () => {
    expect(researchKey({ search_term: "meal kit" }))
      .toBe(researchKey({ search_term: "meal kit", media_type: "ALL", country: "US" }));
  });
});

describe("collectPriorResearch", () => {
  it("reads the conversation's own messages back into one entry per search", () => {
    const history = [
      { role: "user", content: "research ai advertising" },
      researchMessage({
        search_term: "ai advertising",
        media_type: "IMAGE",
        country: "US",
        ads: [ad("Element DMA"), ad("Lumi AI")],
        fetched_at: "2026-08-10T03:53:08.507Z",
      }),
      { role: "user", content: "now video" },
      researchMessage({
        search_term: "ai advertising",
        media_type: "VIDEO",
        country: "US",
        ads: [ad("Motion")],
        fetched_at: "2026-08-10T03:56:00.000Z",
      }),
    ];
    const prior = collectPriorResearch(history);
    expect(prior).toHaveLength(2);
    expect(prior.map((p) => p.media_type)).toEqual(["IMAGE", "VIDEO"]);
  });

  it("collapses a search that ran twice (threads from before the dedupe existed)", () => {
    const history = [
      researchMessage({
        search_term: "ai advertising", media_type: "IMAGE", country: "US",
        ads: [ad("Element DMA")], fetched_at: "2026-08-10T03:53:08.507Z",
      }),
      researchMessage({
        search_term: "ai advertising", media_type: "IMAGE", country: "US",
        ads: [ad("Element DMA"), ad("Lumi AI")], fetched_at: "2026-08-10T03:54:24.754Z",
      }),
    ];
    const prior = collectPriorResearch(history);
    expect(prior).toHaveLength(1);
    // Newest wins: the panel's "load more" extends the ads on the latest message.
    expect(prior[0].ads).toHaveLength(2);
  });

  it("never lets a later empty stamp erase a pull that had ads", () => {
    const history = [
      researchMessage({ search_term: "meal kit", media_type: "ALL", country: "US", ads: [ad("HelloFresh")] }),
      researchMessage({ search_term: "meal kit", media_type: "ALL", country: "US", ads: [] }),
    ];
    expect(collectPriorResearch(history)[0].ads).toHaveLength(1);
  });

  it("keeps an empty search on the record so the block can say it found nothing", () => {
    const prior = collectPriorResearch([
      researchMessage({ search_term: "b2b saas ad automation platform", media_type: "ALL", country: "US", ads: [] }),
    ]);
    expect(prior).toHaveLength(1);
    expect(prior[0].ads).toEqual([]);
  });

  it("ignores messages with no research and survives junk input", () => {
    expect(collectPriorResearch([{ role: "user", content: "hi" }, null, {}])).toEqual([]);
    expect(collectPriorResearch()).toEqual([]);
  });
});

describe("findPriorResearch — the guard the tool runs on", () => {
  const prior = collectPriorResearch([
    researchMessage({
      search_term: "ai advertising", media_type: "IMAGE", country: "US",
      ads: [ad("Element DMA")], fetched_at: "2026-08-10T03:53:08.507Z",
    }),
  ]);

  // The exact repeat observed in the bug: same keyword, same media type, same
  // country, ~76 seconds later, on a turn the user never asked for research.
  it("matches the identical search that caused the duplicate card", () => {
    expect(findPriorResearch(prior, { search_term: "ai advertising", media_type: "IMAGE", country: "US" }))
      .not.toBeNull();
  });

  it("lets a genuinely new search through", () => {
    expect(findPriorResearch(prior, { search_term: "meal kit", media_type: "IMAGE", country: "US" })).toBeNull();
    expect(findPriorResearch(prior, { search_term: "ai advertising", media_type: "VIDEO", country: "US" })).toBeNull();
    expect(findPriorResearch([], { search_term: "ai advertising", media_type: "IMAGE", country: "US" })).toBeNull();
  });
});

describe("summarizePriorResearch — compact, never the raw ads", () => {
  const entry = collectPriorResearch([
    researchMessage({
      search_term: "ai advertising", media_type: "IMAGE", country: "US",
      ads: Array.from({ length: 12 }, (_, i) => ad(`Brand ${i}`, {
        creative_image_url: "https://scontent.example.com/very/long/signed/url",
      })),
      fetched_at: "2026-08-10T03:53:08.507Z",
    }),
  ])[0];

  it("caps how many ads it hands back", () => {
    expect(summarizePriorResearch(entry).ads).toHaveLength(8);
  });

  it("carries no image URLs — those cost more than the search we skipped", () => {
    expect(JSON.stringify(summarizePriorResearch(entry))).not.toContain("scontent.example.com");
  });

  it("keeps what the model actually reasons with", () => {
    const first = summarizePriorResearch(entry).ads[0];
    expect(first.brand).toBe("Brand 0");
    expect(first.headline).toBe("Try it free");
    expect(first.running_since).toBe("2026-05-01");
  });
});

describe("renderPriorResearchBlock", () => {
  it("renders nothing when the chat has never researched", () => {
    expect(renderPriorResearchBlock([])).toBe("");
    expect(renderPriorResearchBlock(undefined)).toBe("");
  });

  it("names the search, the count, and the brands so Blot can answer without re-pulling", () => {
    const block = renderPriorResearchBlock(collectPriorResearch([
      researchMessage({
        search_term: "ai advertising", media_type: "IMAGE", country: "US",
        ads: [ad("Element DMA"), ad("Lumi AI")],
      }),
    ]));
    expect(block).toContain("ai advertising");
    expect(block).toContain("statics");
    expect(block).toContain("2 ads");
    expect(block).toContain("Element DMA, Lumi AI");
    expect(block).toContain("Do NOT call research with action competitor_ads again");
  });

  it("never lists an empty search, so one bad pull can't become a permanent refusal", () => {
    // The block's closing line says never to re-run a listed search. Listing an
    // empty one turned a transient miss into "running it a third time won't
    // change the index" — a real thread where the user asked three times and the
    // same search from a fresh chat returned 30 ads.
    const block = renderPriorResearchBlock(collectPriorResearch([
      researchMessage({ search_term: "ai advertising agent", media_type: "ALL", country: "US", ads: [] }),
    ]));
    expect(block).toBe("");
  });

  it("keeps the pulls that DID return ads when an empty one sits beside them", () => {
    const block = renderPriorResearchBlock(collectPriorResearch([
      researchMessage({ search_term: "ai ads", media_type: "ALL", country: "US", ads: [ad("Madgicx")] }),
      researchMessage({ search_term: "ai advertising agent", media_type: "ALL", country: "US", ads: [] }),
    ]));
    expect(block).toContain("ai ads");
    expect(block).not.toContain("ai advertising agent");
    expect(block).toContain("never tell them a search is pointless to retry");
  });
});
