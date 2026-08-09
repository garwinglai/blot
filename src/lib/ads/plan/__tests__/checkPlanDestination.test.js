/**
 * The pre-launch destination check: Blot opens the page the ads will point at BEFORE the owner
 * approves. Load-bearing behaviors: (a) it never blocks or throws, (b) it stays quiet on a
 * healthy page, and (c) it always RECORDS what happened. (c) is why the Review step can say
 * "checked, all good" — a clean page produces zero notes, so the record is its only trace.
 *
 * And since the read went text-first, (d): the expensive half only fires when the cheap half
 * cannot answer, and Blot never states a fatal absence it hasn't gone and looked at.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const scrapeMock = vi.fn();
const generateMock = vi.fn();

vi.mock("@/services/analysis/onDemand/landingPage", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, scrapeLandingPage: (...a) => scrapeMock(...a) };
});
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: (...a) => generateMock(...a) }));

const { checkPlanDestination, buildDestinationCheckNote } = await import("../checkPlanDestination");

// product_focus is the canonical product object every plan surface reads (see planAccessors).
const planWith = (landing_url) => ({
  product_focus: { name: "Glow Serum", description: "Vitamin C serum", price_cents: 4800, landing_url },
});

// An ordinary page's worth of text. Length matters: under the thin-page threshold the check
// escalates to a visual read, so a two-sentence fixture would silently make every test an
// escalation test.
const PAGE_TEXT = `Glow Serum $48. Add to cart. ${"Vitamin C brightening serum, made for daily use. ".repeat(20)}`;
// What the always-on read asks for: one viewport, no pictures.
const TEXT_ONLY = { viewports: ["mobile"], screenshots: false };
// What comes back when Blot does go and look.
const seenPage = (over = {}) => ({
  markdown: PAGE_TEXT,
  content_hash: "hash-v1",
  viewports: {
    mobile: { tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: false },
    desktop: { tiles: [new Uint8Array([3])], tiles_truncated: false },
  },
  ...over,
});
// The one finding a text read is never allowed to state on its own.
const ABSENCE = { issue: "There is no way to buy anything on this page", fix: "Add a buy button", severity: "critical", claims_missing: true };
const run = (over = {}) =>
  checkPlanDestination({
    planData: planWith("https://shop.com/serum"),
    businessUrl: "https://shop.com",
    usesWebsiteDestination: true,
    objective: "SALES",
    ...over,
  });

beforeEach(() => {
  scrapeMock.mockReset();
  generateMock.mockReset();
  scrapeMock.mockResolvedValue({ markdown: PAGE_TEXT, content_hash: "hash-v1" });
  generateMock.mockResolvedValue({ object: { findings: [] } });
});

describe("when the check should not run at all", () => {
  it("skips native lead forms — no page, and no record, so the Review step shows no row", async () => {
    const { notes, check } = await run({ usesWebsiteDestination: false });
    expect(notes).toEqual([]);
    expect(check).toBeNull();
    expect(scrapeMock).not.toHaveBeenCalled();
  });

  it("skips when there is no URL anywhere (deriveClampNotes already warns about that)", async () => {
    const { notes, check } = await run({ planData: planWith(null), businessUrl: null });
    expect(notes).toEqual([]);
    expect(check).toBeNull();
  });

});

describe("a healthy page raises nothing but still leaves a record", () => {
  it("emits no notes and records status 'clean' with the URL it read", async () => {
    const { notes, check } = await run();
    expect(notes).toEqual([]);
    expect(check.status).toBe("clean");
    expect(check.url).toBe("https://shop.com/serum");
    expect(check.findings).toEqual([]);
    expect(check.checked_at).toBeTruthy();
  });

  it("falls back to the business homepage when the plan has no landing URL of its own", async () => {
    const { check } = await run({ planData: planWith(null) });
    expect(scrapeMock).toHaveBeenCalledWith("https://shop.com", TEXT_ONLY);
    expect(check.url).toBe("https://shop.com");
  });
});

describe("the page cannot be opened", () => {
  it("warns without claiming the page is broken (it may just block bots)", async () => {
    scrapeMock.mockRejectedValue(new Error("timeout"));
    const { notes, check } = await run();
    expect(notes[0].key).toBe("plan_destination_unreachable");
    expect(notes[0].severity).toBe("warn");
    expect(notes[0].detail).toMatch(/blocks automated visits/i);
    expect(check.status).toBe("unreachable");
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("warns on an empty page", async () => {
    scrapeMock.mockResolvedValue({ markdown: null });
    const { notes, check } = await run();
    expect(notes[0].key).toBe("plan_destination_empty");
    expect(check.status).toBe("empty");
  });

  it("warns when the destination is not a web page at all", async () => {
    const { notes, check } = await run({ planData: planWith("myapp://deeplink") });
    expect(notes[0].key).toBe("plan_destination_not_a_web_page");
    expect(check.status).toBe("not_a_web_page");
    expect(scrapeMock).not.toHaveBeenCalled();
  });

  it("normalizes a bare domain rather than rejecting it", async () => {
    await run({ planData: planWith("shop.com/serum") });
    expect(scrapeMock).toHaveBeenCalledWith("https://shop.com/serum", TEXT_ONLY);
  });

  // A 404 comes back as a perfectly readable page: Shopify's is over a thousand characters of
  // store header, search box and product links. Without the status this reviews the 404 template
  // and the plan launches pointing at an address that cannot sell anything.
  describe("the address does not exist", () => {
    const notFound = { markdown: "Page not found. Continue shopping. Search our store.", http_status: 404 };

    it("calls a dead destination critical, and never reads it", async () => {
      scrapeMock.mockResolvedValue(notFound);
      const { notes, check } = await run();
      expect(check.status).toBe("dead");
      expect(notes[0].key).toBe("plan_destination_dead");
      expect(notes[0].severity).toBe("critical");
      expect(notes[0].detail).toMatch(/404/);
      // The whole point: no model ever sees the 404's text.
      expect(generateMock).not.toHaveBeenCalled();
    });

    it("tells the owner plainly, rather than hedging like the may-be-blocked cases", async () => {
      scrapeMock.mockResolvedValue(notFound);
      const { check } = await run();
      const note = buildDestinationCheckNote({ destination_check: check });
      expect(note).toMatch(/does not exist/i);
      expect(note).not.toMatch(/blocks automated visits/i);
    });

    it("reads the page normally on a 200", async () => {
      scrapeMock.mockResolvedValue({ markdown: "Glow Serum, $48", http_status: 200 });
      const { check } = await run();
      expect(check.status).not.toBe("dead");
      expect(generateMock).toHaveBeenCalled();
    });

    // Firecrawl does not always report a status, and refusing to read every page we cannot
    // confirm would break the common case to guard the rare one.
    it("reads the page when no status came back at all", async () => {
      scrapeMock.mockResolvedValue({ markdown: "Glow Serum, $48" });
      const { check } = await run();
      expect(check.status).not.toBe("dead");
      expect(generateMock).toHaveBeenCalled();
    });
  });
});

describe("the mismatch read", () => {
  it("turns findings into notes AND into the record the Review step renders", async () => {
    generateMock.mockResolvedValue({
      object: {
        findings: [
          { issue: "The page is a SaaS waitlist, not a serum", fix: "Point the ads at the serum's product page", severity: "critical" },
          { issue: "No price anywhere on the page", fix: "Show the $48 price", severity: "nonsense" },
        ],
      },
    });
    const { notes, check } = await run();

    expect(notes).toHaveLength(2);
    expect(notes[0].severity).toBe("critical");
    expect(notes[0].title).toContain("SaaS waitlist");
    expect(notes[0].detail).toContain("https://shop.com/serum"); // the owner learns WHAT was checked
    expect(notes[1].severity).toBe("warn"); // unknown severity degrades, never throws

    expect(check.status).toBe("issues");
    expect(check.findings).toHaveLength(2);
    expect(check.findings[0]).toMatchObject({
      severity: "critical",
      issue: "The page is a SaaS waitlist, not a serum",
      fix: "Point the ads at the serum's product page",
    });
    expect(check.findings[1].severity).toBe("warn");
  });

  it("caps at 3 findings, in both the notes and the record", async () => {
    generateMock.mockResolvedValue({
      object: { findings: Array.from({ length: 6 }, (_, i) => ({ issue: `i${i}`, fix: "f", severity: "warn" })) },
    });
    const { notes, check } = await run();
    expect(notes).toHaveLength(3);
    expect(check.findings).toHaveLength(3);
  });

  it("feeds the model what the campaign sells, so it can catch a mismatch", async () => {
    await run();
    const [tier, opts] = generateMock.mock.calls[0];
    const text = opts.messages[0].content.find((p) => p.type === "text").text;
    expect(tier).toBe("fast"); // this fixture has no screenshot, so it's the text read
    expect(text).toContain("Glow Serum");
    expect(text).toContain("$48.00");
    expect(text).toContain("Add to cart"); // the page text
  });

  // Older rows and any read where the model skipped the field: mobile is the only thing that
  // was ever captured back then, so that is the honest default.
  // The record carries what a reader can act on and nothing else. viewport/section existed only
  // to drive the page viewer, which is gone from every surface.
  it("records no coordinate nothing can render", async () => {
    generateMock.mockResolvedValue({ object: { findings: [{ issue: "x", fix: "y", severity: "warn" }] } });
    const { check } = await run();
    expect(check.findings[0]).toEqual({ severity: "warn", issue: "x", fix: "y" });
  });

  it("makes no layout claims on the always-on read, which has never seen the page", async () => {
    await run();
    const [, opts] = generateMock.mock.calls[0];
    expect(opts.system).toMatch(/Say nothing about layout/i);
  });

  it("raises nothing when the model call dies, and does NOT claim a clean read it never did", async () => {
    generateMock.mockRejectedValue(new Error("model down"));
    const { notes, check } = await run();
    expect(notes).toEqual([]);
    expect(check.status).toBe("unjudged");
  });
});

/**
 * TEXT FIRST, EYES ON DOUBT.
 *
 * Vision costs two more paid fetches and ~14k tokens of images, and it buys layout advice that
 * lands at the moment the owner can act on it least. So it fires only when the cheap read cannot
 * answer: a page with no text to read, or a fatal finding that text alone may not state.
 */
describe("the ordinary page never pays for a visual read", () => {
  it("reads text only, on one viewport, through the cheap tier", async () => {
    await run();
    expect(scrapeMock).toHaveBeenCalledTimes(1);
    expect(scrapeMock).toHaveBeenCalledWith("https://shop.com/serum", TEXT_ONLY);
    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(generateMock.mock.calls[0][0]).toBe("fast");
    expect(generateMock.mock.calls[0][1].messages[0].content.filter((p) => p.type === "image")).toHaveLength(0);
  });

  it("stays on text for findings that are only a matter of degree", async () => {
    generateMock.mockResolvedValue({
      object: { findings: [{ issue: "The price sits below three screens of brand story", fix: "Move it up", severity: "warn" }] },
    });
    const { check } = await run();
    expect(check.findings[0].severity).toBe("warn");
    expect(scrapeMock).toHaveBeenCalledTimes(1); // never went and looked
  });

  it("states a fatal finding straight from text when it is a POSITIVE claim", async () => {
    // "The page sells something else" is a thing the words prove. No look required.
    generateMock.mockResolvedValue({
      object: { findings: [{ issue: "This page sells a phone case, not the serum", fix: "Point the ads at the serum page", severity: "critical", claims_missing: false }] },
    });
    const { check } = await run();
    expect(check.findings[0].severity).toBe("critical");
    expect(scrapeMock).toHaveBeenCalledTimes(1);
  });
});

describe("Blot never states a fatal absence it hasn't looked at", () => {
  // Firecrawl is asked for main content only, so a sticky buy bar, a price in a widget or a form
  // in an iframe can be missing from the text and in plain sight on the page. Telling an owner
  // their working store has no checkout is worse than anything this check prevents.
  it("goes and looks when the cheap read suspects something is missing", async () => {
    scrapeMock.mockResolvedValue(seenPage());
    generateMock
      .mockResolvedValueOnce({ object: { findings: [ABSENCE] } })
      .mockResolvedValueOnce({ object: { findings: [ABSENCE] } });

    const { check } = await run();

    expect(scrapeMock).toHaveBeenCalledTimes(2);
    expect(scrapeMock).toHaveBeenLastCalledWith("https://shop.com/serum"); // both viewports, screenshots
    const [tier, opts] = generateMock.mock.calls[1];
    expect(tier).toBe("premium");
    expect(opts.messages[0].content.filter((p) => p.type === "image")).toHaveLength(3);
    // Confirmed by looking, so it ships.
    expect(check.findings[0].severity).toBe("critical");
  });

  it("drops the finding when the look says otherwise", async () => {
    scrapeMock.mockResolvedValue(seenPage());
    generateMock
      .mockResolvedValueOnce({ object: { findings: [ABSENCE] } })
      .mockResolvedValueOnce({ object: { findings: [] } }); // the buy bar was there all along
    const { check } = await run();
    expect(check.status).toBe("clean");
    expect(check.findings).toEqual([]);
  });

  it("drops it rather than reporting it when Blot could not go and look", async () => {
    scrapeMock.mockResolvedValueOnce({ markdown: PAGE_TEXT, content_hash: "hash-v1" }).mockRejectedValue(new Error("timeout"));
    generateMock.mockResolvedValue({
      object: { findings: [ABSENCE, { issue: "The hero is vague", fix: "Say what it does", severity: "warn" }] },
    });
    const { check } = await run();
    // The suspicion goes. The warn it arrived with does not.
    expect(check.findings).toHaveLength(1);
    expect(check.findings[0].issue).toBe("The hero is vague");
  });

  // The model's own flag is the real answer. The word test is the backstop for when it omits the
  // field, and it errs toward escalating because being wrong costs one look.
  it("catches an absence claim even when the model forgets to flag it", async () => {
    scrapeMock.mockResolvedValue(seenPage());
    generateMock.mockResolvedValue({
      object: { findings: [{ issue: "There is no price anywhere on the page", fix: "Show it", severity: "critical" }] },
    });
    await run();
    expect(scrapeMock).toHaveBeenCalledTimes(2);
  });

  // Only criticals are held to this. A warn that guesses wrong costs a moment.
  it("lets a warn say something is missing without going to look", async () => {
    generateMock.mockResolvedValue({
      object: { findings: [{ issue: "No reviews anywhere on the page", fix: "Add a few", severity: "warn", claims_missing: true }] },
    });
    await run();
    expect(scrapeMock).toHaveBeenCalledTimes(1);
  });
});

describe("a page with no text to read", () => {
  const thin = { markdown: "Loading...", content_hash: "hash-thin" };

  it("goes and looks, because a text read of a browser-rendered page is a read of nothing", async () => {
    scrapeMock.mockResolvedValueOnce(thin).mockResolvedValue(seenPage({ markdown: "Loading..." }));
    await run();
    expect(scrapeMock).toHaveBeenCalledTimes(2);
    expect(generateMock.mock.calls[1][0]).toBe("premium");
  });

  it("still records a verdict when the look fails and the text read had one", async () => {
    scrapeMock.mockResolvedValueOnce(thin).mockRejectedValue(new Error("timeout"));
    generateMock.mockResolvedValue({ object: { findings: [{ issue: "Nothing on this page", fix: "Check it", severity: "warn" }] } });
    const { check } = await run();
    expect(check.status).toBe("issues");
  });

  it("owns the miss when neither read produced anything", async () => {
    scrapeMock.mockResolvedValueOnce(thin).mockRejectedValue(new Error("timeout"));
    generateMock.mockRejectedValue(new Error("model down"));
    const { check } = await run();
    expect(check.status).toBe("unjudged");
  });
});

describe("what the visual read is told about what it can see", () => {
  const escalate = () => {
    generateMock
      .mockResolvedValueOnce({ object: { findings: [ABSENCE] } })
      .mockResolvedValue({ object: { findings: [] } });
  };

  it("labels every section with its device, or a returned section number means nothing", async () => {
    scrapeMock.mockResolvedValue(seenPage());
    escalate();
    await run();
    const labels = generateMock.mock.calls[1][1].messages[0].content.filter((p) => p.type === "text").map((p) => p.text);
    expect(labels).toContain("PHONE section 1 of 2:");
    expect(labels).toContain("DESKTOP section 1 of 1:");
    // Read both, rank neither.
    expect(generateMock.mock.calls[1][1].system).toMatch(/Read both/i);
    expect(generateMock.mock.calls[1][1].system).not.toMatch(/WEIGH THE PHONE HEAVIER/);
  });

  // A page taller than the tiler's ceiling arrives with its foot missing. A model that hasn't
  // been told stops at the last section it got and reports the returns policy as absent, which
  // is a manufactured finding on a page that is fine.
  it("says so when it was only shown PART of the page", async () => {
    scrapeMock.mockResolvedValue(seenPage({
      viewports: {
        mobile: { tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: true },
        desktop: { tiles: [new Uint8Array([3])], tiles_truncated: false },
      },
    }));
    escalate();
    await run();
    const [, opts] = generateMock.mock.calls[1];
    expect(opts.system).toMatch(/shown only PART of this page/i);
    expect(opts.messages[0].content[0].text).toMatch(/PHONE.*continues past the last one/is);
  });

  it("claims the whole page only when it really got the whole page", async () => {
    scrapeMock.mockResolvedValue(seenPage());
    escalate();
    await run();
    expect(generateMock.mock.calls[1][1].system).not.toMatch(/shown only PART/i);
  });

  it("owns a text cut differently with and without screenshots covering the rest", async () => {
    scrapeMock.mockResolvedValue(seenPage({ markdown_truncated: true }));
    escalate();
    await run();
    // The always-on read has nothing covering the rest and must not claim otherwise.
    expect(generateMock.mock.calls[0][1].messages[0].content[0].text).toMatch(/nothing covering the rest/i);
    expect(generateMock.mock.calls[1][1].messages[0].content[0].text).toMatch(/screenshots cover the rest/i);
  });
});

/**
 * There is no cache. Every build reads the page.
 *
 * A clean read used to be reusable for 7 days behind a content hash, which was worth having when
 * a fresh read cost two paid screenshot scrapes and a vision call. Text-first made the fetch
 * unconditional — the hash came from it — so reuse saved one cheap model call and cost two DB
 * queries, three guards, and a page that could be restyled without the words changing.
 */
describe("no cache: every build reads the page", () => {
  it("reads and judges even when this exact page was just checked", async () => {
    // Nothing is consulted about earlier builds, so there is nothing to consult with.
    const { check } = await run();
    expect(check.status).toBe("clean");
    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(scrapeMock).toHaveBeenCalledTimes(1);
    expect(scrapeMock).toHaveBeenCalledWith("https://shop.com/serum", TEXT_ONLY);
  });

  // The hash existed only to answer "same page as last time?". With nothing asking, storing it
  // was a field the record carried and nothing read.
  it("stamps no content hash on the record", async () => {
    const { check } = await run();
    expect(check).not.toHaveProperty("content_hash");
    expect(Object.keys(check).sort()).toEqual(["checked_at", "findings", "status", "url"]);
  });
});
