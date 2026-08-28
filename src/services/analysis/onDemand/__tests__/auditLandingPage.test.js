/**
 * The standalone page read. The failures worth guarding are the ones that produce a CONFIDENT
 * WRONG ANSWER rather than an error: reviewing a 404 as if it were the landing page, and pointing a
 * finding at a place on the page it isn't about.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const scrapeMock = vi.fn();
const readSpeedMock = vi.fn();
const generateObjectMock = vi.fn();

vi.mock("../landingPage", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, scrapeLandingPage: (...a) => scrapeMock(...a) };
});
vi.mock("@/services/analysis/pageSpeedCache", () => ({
  readSpeed: (...a) => readSpeedMock(...a),
  FULL_WAIT_MS: 65000,
}));
vi.mock("@/lib/ai/core/router", () => ({
  generateObjectWithFallback: (...a) => generateObjectMock(...a),
}));

const persistMock = vi.fn();
const deleteMock = vi.fn();
vi.mock("../pageShots", () => ({
  persistPageShots: (...a) => persistMock(...a),
  deletePageShots: (...a) => deleteMock(...a),
}));

const { auditLandingPage } = await import("../auditLandingPage");
const { CITED_SOURCE_KEYS } = await import("@/constants/citedSources");

const PAGE = {
  markdown: "Glow Serum. $34.95. Add to cart.",
  markdown_truncated: false,
  http_status: 200,
  content_hash: "abc123",
  screenshot_url: "https://shot/full.png",
  dismissed: [],
  viewports: {
    mobile: { tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: false },
    desktop: { tiles: [new Uint8Array([3])], tiles_truncated: false },
  },
};

const MODEL_OK = {
  object: {
    findings: [
      { action: "Put the price next to the buy button", issue: "No price above the fold", fix: "Put $34.95 next to the buy button", severity: "important", effort: "quick", category: "first_screen", viewport: "mobile", section: 1 },
    ],
    working: ["The hero photo shows the product being used"],
    summary: "Solid page, one thing to move.",
    verdict: "fix_first",
  },
};

beforeEach(() => {
  vi.clearAllMocks();
  scrapeMock.mockResolvedValue(PAGE);
  readSpeedMock.mockResolvedValue(null);
  generateObjectMock.mockResolvedValue(MODEL_OK);
  persistMock.mockResolvedValue(null);
});

describe("a dead address is never reviewed", () => {
  it("stops before the model call on a 404, so nothing is written about the error template", async () => {
    scrapeMock.mockResolvedValue({ ...PAGE, http_status: 404 });
    const out = await auditLandingPage({ url: "https://shop.com/typo" });

    expect(out.status).toBe("dead");
    expect(out.error).toContain("404");
    expect(out.findings).toEqual([]);
    // The expensive half never ran — a dead link costs the scrape and nothing else.
    expect(generateObjectMock).not.toHaveBeenCalled();
  });

  it("reads the page when the scraper reported no status at all", async () => {
    scrapeMock.mockResolvedValue({ ...PAGE, http_status: null });
    expect((await auditLandingPage({ url: "https://shop.com" })).status).toBe("ok");
  });
});

describe("addresses it should not even try to open", () => {
  it("refuses a non-web scheme without scraping", async () => {
    const out = await auditLandingPage({ url: "myapp://deeplink" });
    expect(out.status).toBe("unreachable");
    expect(scrapeMock).not.toHaveBeenCalled();
  });

  it("refuses an internal host (SSRF), without scraping", async () => {
    const out = await auditLandingPage({ url: "http://192.168.1.1/admin" });
    expect(out.status).toBe("unreachable");
    expect(scrapeMock).not.toHaveBeenCalled();
  });

  it("accepts a bare domain, because that is how owners paste a URL", async () => {
    const out = await auditLandingPage({ url: "nomohaus.com" });
    expect(out.status).toBe("ok");
    expect(scrapeMock).toHaveBeenCalledWith("https://nomohaus.com");
  });
});

describe("a finding points somewhere the viewer can actually scroll to", () => {
  // Section numbers RESTART per viewport, so a section with no device names a place nobody can
  // find — and the viewer would scroll confidently to the wrong part of the page.
  it("drops the section when the model didn't say which device it saw it on", async () => {
    generateObjectMock.mockResolvedValue({
      object: { ...MODEL_OK.object, findings: [{ ...MODEL_OK.object.findings[0], viewport: "everywhere", section: 3 }] },
    });
    const [f] = (await auditLandingPage({ url: "https://shop.com" })).findings;
    expect(f.viewport).toBeNull();
    expect(f.section).toBe(0);
  });

  it("keeps a section that names its device", async () => {
    const [f] = (await auditLandingPage({ url: "https://shop.com" })).findings;
    expect(f.viewport).toBe("mobile");
    expect(f.section).toBe(1);
  });

  it("treats a whole-page finding as section 0 rather than inventing a place", async () => {
    generateObjectMock.mockResolvedValue({
      object: { ...MODEL_OK.object, findings: [{ ...MODEL_OK.object.findings[0], section: 0 }] },
    });
    expect((await auditLandingPage({ url: "https://shop.com" })).findings[0].section).toBe(0);
  });
});

describe("findings come back ranked, and a bad verdict is repaired", () => {
  it("leads with criticals whatever order the model returned them in", async () => {
    generateObjectMock.mockResolvedValue({
      object: {
        ...MODEL_OK.object,
        findings: [
          { issue: "Minor thing", fix: "x", severity: "minor", category: "trust", viewport: "both", section: 0 },
          { issue: "Sells a different product", fix: "y", severity: "critical", category: "match", viewport: "both", section: 0 },
        ],
      },
    });
    const out = await auditLandingPage({ url: "https://shop.com" });
    expect(out.findings.map((f) => f.severity)).toEqual(["critical", "minor"]);
  });

  it("derives a verdict the findings support when the model returns junk", async () => {
    generateObjectMock.mockResolvedValue({
      object: {
        ...MODEL_OK.object,
        verdict: "looks great!",
        findings: [{ issue: "Sells a different product", fix: "y", severity: "critical", category: "match", viewport: "both", section: 0 }],
      },
    });
    expect((await auditLandingPage({ url: "https://shop.com" })).verdict).toBe("not_ready");
  });

  it("an unrecognized severity is 'important', never dropped", async () => {
    generateObjectMock.mockResolvedValue({
      object: { ...MODEL_OK.object, findings: [{ ...MODEL_OK.object.findings[0], severity: "High" }] },
    });
    expect((await auditLandingPage({ url: "https://shop.com" })).findings[0].severity).toBe("important");
  });
});

describe("every finding renders as a task, whatever the model returned", () => {
  it("keeps the short action as the card's headline", async () => {
    const [f] = (await auditLandingPage({ url: "https://shop.com" })).findings;
    expect(f.action).toBe("Put the price next to the buy button");
    expect(f.effort).toBe("quick");
  });

  // A card with no title is worse than a long one.
  it("falls back to the issue when the model gave no action", async () => {
    generateObjectMock.mockResolvedValue({
      object: { ...MODEL_OK.object, findings: [{ ...MODEL_OK.object.findings[0], action: "" }] },
    });
    expect((await auditLandingPage({ url: "https://shop.com" })).findings[0].action).toBe("No price above the fold");
  });

  // Never promise a quick win we cannot back.
  it("degrades an unrecognised effort to the middle, never to 'quick'", async () => {
    generateObjectMock.mockResolvedValue({
      object: { ...MODEL_OK.object, findings: [{ ...MODEL_OK.object.findings[0], effort: "trivial" }] },
    });
    expect((await auditLandingPage({ url: "https://shop.com" })).findings[0].effort).toBe("moderate");
  });
});

describe("the instructions that stop the read losing credibility", () => {
  const systemOf = () => generateObjectMock.mock.calls.at(-1)[1].system;
  const promptOf = () =>
    generateObjectMock.mock.calls.at(-1)[1].messages[0].content.find((p) => p.type === "text").text;

  // Live on blot.dev the read said a slow page "will cost you Quality Score, raise CPCs". Quality
  // Score is Google Ads. To someone who buys Meta daily that one line discredits the whole report.
  it("says the traffic is Meta and names the Google mechanic not to reach for", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    expect(promptOf()).toMatch(/META/);
    expect(promptOf()).toMatch(/Quality Score/i);
    expect(promptOf()).toMatch(/quality ranking is about creative against competitors, not page speed/i);
  });

  // It prescribed "AVIF instead of WebP" having never been told either format.
  it("forbids inventing technical details, not just prices", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    expect(promptOf()).toMatch(/Never invent a technical detail/i);
  });

  // "critical" meant whatever the model felt, so it led with a price "mismatch" that was agreement.
  it("gives severity a closed rubric, and says several plans is not a contradiction", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    expect(systemOf()).toMatch(/SEVERITY IS A RULE, NOT A FEELING/);
    expect(systemOf()).toMatch(/several plans, or a range, is not a contradiction/i);
  });

  it("tells the model who is reading, so it skips what they already know", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    expect(systemOf()).toMatch(/RUNS THEIR OWN META ADS AND IS GOOD AT IT/);
  });
});

describe("the match check is only claimed when it is possible", () => {
  it("tells the model it has NOT been told what the ads sell when no product is given", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    const prompt = promptText();
    expect(prompt).toMatch(/have NOT been told what they sell/i);
  });

  it("hands over the product from the record so the page can be checked against it", async () => {
    await auditLandingPage({
      url: "https://shop.com",
      product: { selling: "Glow Serum", price: "$34.95" },
      objective: "OUTCOME_SALES",
    });
    const prompt = promptText();
    expect(prompt).toContain("Glow Serum");
    expect(prompt).toContain("$34.95");
    // The objective travels as a FACT now. What it implies for this page is the model's call —
    // the lookup table that answered it for them is gone, along with the checkout advice it gave
    // every free-trial page.
    expect(prompt).toMatch(/optimizes for SALES/);
  });

  const promptText = () => {
    const call = generateObjectMock.mock.calls.at(-1)[1];
    return call.messages[0].content.find((p) => p.type === "text").text;
  };
});

/**
 * ⚠️ THE REGRESSION THIS EXISTS FOR. The first live run of this feature died with "Invalid prompt:
 * The messages do not match the ModelMessage[] schema" — the code passed `buildPageModelContent`,
 * which emits `{type:"media"}` parts. That is the TOOL RESULT dialect; a user message needs
 * `{type:"image", image}`. Every unit test mocks the router, so nothing validated the shape and the
 * whole suite passed while the feature could not make a single successful call.
 */
describe("the screenshots are attached in the dialect a user message accepts", () => {
  const contentOf = () => generateObjectMock.mock.calls.at(-1)[1].messages[0].content;

  it("sends image parts, never the tool-result media parts", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    const content = contentOf();
    expect(content.some((p) => p.type === "media")).toBe(false);
    const images = content.filter((p) => p.type === "image");
    expect(images.length).toBe(3); // 2 phone sections + 1 desktop
    for (const part of images) expect(part.image).toBeInstanceOf(Uint8Array);
  });

  it("uses only part types the model message schema allows", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    for (const part of contentOf()) expect(["text", "image"]).toContain(part.type);
  });

  // Section numbers restart per device, so an unlabelled pile of tiles makes every number the model
  // returns meaningless.
  it("labels each section with its device and position", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    const labels = contentOf().filter((p) => p.type === "text").map((p) => p.text);
    expect(labels).toContain("PHONE section 1 of 2:");
    expect(labels).toContain("PHONE section 2 of 2:");
    expect(labels).toContain("DESKTOP section 1 of 1:");
  });

  it("sends a text-only message when no screenshot came back", async () => {
    scrapeMock.mockResolvedValue({ ...PAGE, viewports: {} });
    await auditLandingPage({ url: "https://shop.com" });
    const content = contentOf();
    expect(content.every((p) => p.type === "text")).toBe(true);
  });
});

describe("losing half the read never costs the whole read", () => {
  it("returns a page read with no speed section when the measurement is unavailable", async () => {
    readSpeedMock.mockRejectedValue(new Error("no key"));
    const out = await auditLandingPage({ url: "https://shop.com" });
    expect(out.status).toBe("ok");
    expect(out.speed).toBeNull();
  });

  it("reports unreachable rather than throwing when the scrape fails", async () => {
    scrapeMock.mockRejectedValue(new Error("firecrawl down"));
    const out = await auditLandingPage({ url: "https://shop.com" });
    expect(out.status).toBe("unreachable");
    expect(generateObjectMock).not.toHaveBeenCalled();
  });

  it("passes the meter through, or the LLM call is free to us", async () => {
    const meter = { userId: "u1", supabase: {}, action: "page_audit" };
    await auditLandingPage({ url: "https://shop.com", meter });
    expect(generateObjectMock.mock.calls.at(-1)[1].meter).toBe(meter);
  });
});

/**
 * ⚠️ A CITATION THAT 404s IS WORSE THAN NO CITATION. It looks verified right up until the owner
 * clicks it, and by then the damage is to everything else in the report. So the model names a KEY
 * out of a set we ship and we own the link — and a key we do not recognise has to be dropped, not
 * rendered as a tag pointing nowhere. Models invent references fluently and confidently.
 */
describe("a statistic can only stand behind a source we own", () => {
  const withSourceKey = (source_key) => {
    generateObjectMock.mockResolvedValue({
      object: { ...MODEL_OK.object, findings: [{ ...MODEL_OK.object.findings[0], source_key }] },
    });
    return auditLandingPage({ url: "https://shop.com" });
  };

  it("keeps a key that is in the allowlist", async () => {
    expect((await withSourceKey("lcp")).findings[0].source_key).toBe("lcp");
  });

  it("drops an invented one, leaving the claim as plain text", async () => {
    expect((await withSourceKey("baymard_2024")).findings[0].source_key).toBe(null);
  });

  /** A model that reaches for a URL is doing the exact thing the allowlist exists to prevent. */
  it("drops a URL, however real it looks", async () => {
    expect((await withSourceKey("https://web.dev/articles/lcp")).findings[0].source_key).toBe(null);
  });

  it("is null on a finding that cited nothing, which is almost all of them", async () => {
    expect((await withSourceKey(null)).findings[0].source_key).toBe(null);
    const [f] = (await auditLandingPage({ url: "https://shop.com" })).findings;
    expect(f.source_key).toBe(null);
  });

  it("offers the model the keys that exist rather than letting it guess at names", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    const schema = generateObjectMock.mock.calls.at(-1)[1].schema;
    const described = schema.shape.findings.element.shape.source_key.description;
    for (const key of CITED_SOURCE_KEYS) expect(described).toContain(key);
  });
});

/**
 * ⚠️ THE PICTURES OUTLIVE THE CAPTURE HOST'S LINKS, WHICH IS WHY THEY ARE STORED AT ALL. The two
 * failure directions are not symmetrical and both are guarded here: an upload that fails must cost
 * a picture and never the read, and a read that fails must not leave uploaded blobs with no row
 * that will ever point at them.
 */
describe("keeping the page's pictures", () => {
  const storage = { supabase: {}, userId: "u1" };

  it("runs without storage at all, and simply leaves nothing behind", async () => {
    const out = await auditLandingPage({ url: "https://shop.com" });
    expect(out.status).toBe("ok");
    expect(out.shot_paths).toBe(null);
  });

  it("hands the stored paths back for the row to carry", async () => {
    persistMock.mockResolvedValue({ mobile: { path: "u1/r/mobile.jpg" } });
    const out = await auditLandingPage({ url: "https://shop.com", storage });
    expect(out.shot_paths).toEqual({ mobile: { path: "u1/r/mobile.jpg" } });
  });

  /** Losing a paid-for read over a screenshot would be the wrong trade in every case. */
  it("still returns the read when the upload fails outright", async () => {
    persistMock.mockRejectedValue(new Error("bucket missing"));
    const out = await auditLandingPage({ url: "https://shop.com", storage });
    expect(out.status).toBe("ok");
    expect(out.shot_paths).toBe(null);
  });

  /**
   * ⚠️ THE LEAK THE OTHER WAY. The panel's Cancel button aborts mid-call, and the upload started
   * before it. Nothing walks the bucket, so a blob whose row was never written is an orphan the
   * 30-day prune can never find.
   */
  it("sweeps the pictures when the read is cancelled after they were uploaded", async () => {
    persistMock.mockResolvedValue({ mobile: { path: "u1/r/mobile.jpg" } });
    generateObjectMock.mockRejectedValue(new Error("aborted"));
    // ⚠️ ALREADY DONE BY THE TIME IT THROWS, not scheduled. The route answers the moment this
    // rejects and a serverless instance can freeze right there, so a detached cleanup is a coin
    // flip that leaves the orphan it exists to prevent.
    await expect(auditLandingPage({ url: "https://shop.com", storage })).rejects.toThrow("aborted");
    expect(deleteMock).toHaveBeenCalledWith([{ mobile: { path: "u1/r/mobile.jpg" } }], storage);
  });

  it("has nothing to sweep when the read fails before anything was uploaded", async () => {
    persistMock.mockResolvedValue(null);
    generateObjectMock.mockRejectedValue(new Error("aborted"));
    await expect(auditLandingPage({ url: "https://shop.com", storage })).rejects.toThrow("aborted");
    expect(deleteMock).not.toHaveBeenCalled();
  });
});

/**
 * ⚠️ THE FRAME WAS BEING CHOSEN SILENTLY AND EVERY FINDING HUNG OFF IT. Live on blot.dev, a SaaS
 * free-trial page was read as a checkout, so it recommended putting $59/month on the first screen —
 * right for a store, and reliably fewer signups on a trial page. The owner could only discover the
 * wrong frame by reading advice that felt off.
 *
 * Declared FIRST in the schema so the model commits to a shape and reasons from it, and shown to
 * the owner verbatim so a wrong one is caught in a glance.
 */
describe("what Blot took the page to be", () => {
  const withType = (page_type) => {
    generateObjectMock.mockResolvedValue({ object: { ...MODEL_OK.object, page_type } });
    return auditLandingPage({ url: "https://shop.com" });
  };

  it("comes back as the model's own words", async () => {
    expect((await withType("a free trial signup")).page_type).toBe("a free trial signup");
  });

  /** ⚠️ ASKED BEFORE THE FINDINGS. Declared after, it would be a label written to fit them. */
  it("is asked for before anything it would decide", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    const keys = Object.keys(generateObjectMock.mock.calls.at(-1)[1].schema.shape);
    expect(keys.indexOf("page_type")).toBeLessThan(keys.indexOf("findings"));
  });

  /** ⚠️ FREE TEXT, NOT AN ENUM — our list of shapes would be the same mistake one level up. */
  it("takes a shape nobody put on a list", async () => {
    expect((await withType("a deposit page for a wedding venue")).page_type)
      .toBe("a deposit page for a wedding venue");
  });

  it("is told to read it off the business, never off the campaign objective", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    const described = generateObjectMock.mock.calls.at(-1)[1].schema.shape.page_type.description;
    expect(described).toMatch(/never from the campaign objective/i);
  });

  it("is null rather than a guess when the model gave nothing", async () => {
    expect((await withType("")).page_type).toBe(null);
  });
});


/**
 * ⚠️ THE FIRST REPORT ON ANY NEW PAGE HAD NO SPEED SECTION, which is the report a new user sees.
 * Cold Lighthouse passes run 17.6 to 34.5 seconds and the wait was 20, so most of them lost. Live
 * on nomohaus.com the whole section was simply absent with nothing saying why, and the audit stored
 * that null permanently — re-analyzing was the only way to ever see a number.
 */
describe("the speed reading is waited for, not cut off", () => {
  it("waits the full measurement rather than a fraction of it", async () => {
    await auditLandingPage({ url: "https://shop.com" });
    expect(readSpeedMock).toHaveBeenCalledWith("https://shop.com", expect.objectContaining({ wait: 65000 }));
  });

  /**
   * ⚠️ WAITING LONGER MUST NOT MEAN FAILING HARDER. Past the PSI requests' own abort there is
   * nothing left to wait for, and a measurement that never lands has to cost the speed section
   * rather than the read the owner paid for.
   */
  it("still returns the read when the measurement never lands", async () => {
    readSpeedMock.mockRejectedValue(new Error("timed out"));
    const out = await auditLandingPage({ url: "https://shop.com" });
    expect(out.status).toBe("ok");
    expect(out.speed).toBeNull();
    expect(out.findings.length).toBeGreaterThan(0);
  });
});
