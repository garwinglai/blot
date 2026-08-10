import { describe, it, expect, vi, beforeEach } from "vitest";

const searchAdLibrary = vi.fn();
vi.mock("@/services/scrapeCreators/adLibrary", () => ({
  searchAdLibrary: (...args) => searchAdLibrary(...args),
}));

const { createResearchCompetitorAdsTool } = await import("../researchCompetitorAds");

const ad = (brand) => ({
  id: `${brand}-1`,
  page_name: brand,
  ad_creative_bodies: ["Bold hook, clean split layout."],
  ad_creative_link_titles: ["Try it free"],
  ad_delivery_start_time: "2026-05-01T00:00:00.000Z",
  creative_image_url: "https://scontent.example.com/signed/url",
});

// The conversation as it actually looked when the bug fired: one research turn,
// then ordinary planning turns with no research on them.
const historyWithResearch = (mediaType = "IMAGE") => [
  { role: "user", content: "try searching for ai advertising" },
  {
    role: "assistant",
    content: "The closest match worth using as a reference is the Element DMA ad.",
    metadata: {
      research_results: {
        search_term: "ai advertising",
        media_type: mediaType,
        country: "US",
        ads: [ad("Element DMA"), ad("Lumi AI")],
        fetched_at: "2026-08-10T03:53:08.507Z",
      },
    },
  },
  { role: "user", content: "okay generate for me." },
  { role: "assistant", content: "Before I build, I need two quick confirmations." },
];

const run = (ctx, args) =>
  createResearchCompetitorAdsTool(ctx).execute({
    search_terms: "ai advertising",
    media_type: "IMAGE",
    country: "US",
    ...args,
  });

beforeEach(() => {
  searchAdLibrary.mockReset();
  searchAdLibrary.mockResolvedValue({ ads: [ad("Fresh Brand")], cursor: "abc" });
});

describe("research_competitor_ads — repeat of a search this chat already ran", () => {
  it("does not pull the Ad Library again", async () => {
    await run({ history: historyWithResearch() });
    expect(searchAdLibrary).not.toHaveBeenCalled();
  });

  it("returns no research_results, so no second card renders in the chat", async () => {
    const parsed = JSON.parse(await run({ history: historyWithResearch() }));
    expect(parsed.research_results).toBeUndefined();
    expect(parsed.prior_research.ad_count).toBe(2);
    expect(parsed.prior_research.ads[0].brand).toBe("Element DMA");
  });

  it("tells the model there is no new card to point at", async () => {
    const parsed = JSON.parse(await run({ history: historyWithResearch() }));
    expect(parsed.prior_research.note).toMatch(/no new research card/i);
  });

  it("reads the precomputed ctx.priorResearch when runBlot supplies it", async () => {
    const ctx = {
      priorResearch: [
        {
          key: "ai advertising::IMAGE::US",
          search_term: "ai advertising",
          media_type: "IMAGE",
          country: "US",
          fetched_at: "2026-08-10T03:53:08.507Z",
          ads: [ad("Element DMA")],
        },
      ],
    };
    const parsed = JSON.parse(await run(ctx));
    expect(searchAdLibrary).not.toHaveBeenCalled();
    expect(parsed.prior_research.ad_count).toBe(1);
  });
});

describe("research_competitor_ads — searches that must still run", () => {
  it("runs a new keyword", async () => {
    const parsed = JSON.parse(await run({ history: historyWithResearch() }, { search_terms: "meal kit" }));
    expect(searchAdLibrary).toHaveBeenCalledOnce();
    expect(parsed.research_results.search_term).toBe("meal kit");
  });

  it("runs the same keyword under a different media type", async () => {
    const parsed = JSON.parse(await run({ history: historyWithResearch() }, { media_type: "VIDEO" }));
    expect(searchAdLibrary).toHaveBeenCalledOnce();
    expect(parsed.research_results.media_type).toBe("VIDEO");
  });

  it("runs the first search of a conversation", async () => {
    const parsed = JSON.parse(await run({ history: [] }));
    expect(searchAdLibrary).toHaveBeenCalledOnce();
    expect(parsed.research_results.ads).toHaveLength(1);
  });

  it("re-runs a search that came back empty — a repeat is the user's call, not a cached nothing", async () => {
    const history = [
      {
        role: "assistant",
        content: "Nothing on that term.",
        metadata: {
          research_results: {
            search_term: "ai advertising", media_type: "IMAGE", country: "US",
            ads: [], empty_reason: "no_active_ads",
          },
        },
      },
    ];
    await run({ history });
    expect(searchAdLibrary).toHaveBeenCalledOnce();
  });

  it("works with no ctx at all (the tool is used outside runBlot too)", async () => {
    const parsed = JSON.parse(await run(undefined));
    expect(parsed.research_results).toBeDefined();
  });
});
