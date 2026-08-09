/**
 * The pre-launch destination check: Blot opens the page the ads will point at BEFORE the owner
 * approves. Load-bearing behaviors: (a) it never blocks or throws, (b) it stays quiet on a
 * healthy page, and (c) it always RECORDS what happened. (c) is why the Review step can say
 * "checked, all good" — a clean page produces zero notes, so the record is its only trace.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const scrapeMock = vi.fn();
const generateMock = vi.fn();

vi.mock("@/services/analysis/onDemand/landingPage", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, scrapeLandingPage: (...a) => scrapeMock(...a) };
});
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: (...a) => generateMock(...a) }));
const priorMock = vi.fn();
vi.mock("../priorDestinationCheck", () => ({ findPriorDestinationCheck: (...a) => priorMock(...a) }));

const { checkPlanDestination } = await import("../checkPlanDestination");

// product_focus is the canonical product object every plan surface reads (see planAccessors).
const planWith = (landing_url) => ({
  product_focus: { name: "Glow Serum", description: "Vitamin C serum", price_cents: 4800, landing_url },
});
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
  priorMock.mockReset();
  scrapeMock.mockResolvedValue({ markdown: "Glow Serum $48. Add to cart.", content_hash: "hash-v1" });
  generateMock.mockResolvedValue({ object: { findings: [] } });
  priorMock.mockResolvedValue(null); // no earlier read of this page unless a test says so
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
    expect(scrapeMock).toHaveBeenCalledWith("https://shop.com");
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
    expect(scrapeMock).toHaveBeenCalledWith("https://shop.com/serum");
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

  it("SHOWS the model the page on BOTH devices, not just its text", async () => {
    // The screenshot was already being fetched and discarded. Half of what decides whether a
    // page converts (what's on screen before scrolling, what's buried) is invisible in markdown,
    // and a page can be clean on a phone and broken wide.
    scrapeMock.mockResolvedValue({
      markdown: "Glow Serum $48.",
      viewports: {
        mobile: { tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: false },
        desktop: { tiles: [new Uint8Array([3])], tiles_truncated: false },
      },
    });
    await run();
    const [tier, opts] = generateMock.mock.calls[0];
    expect(tier).toBe("premium"); // a vision-capable chain, Anthropic first
    expect(opts.messages[0].content.filter((p) => p.type === "image")).toHaveLength(3);

    // Every image is labelled with its device, or a returned section number means nothing.
    const labels = opts.messages[0].content.filter((p) => p.type === "text").map((p) => p.text);
    expect(labels).toContain("PHONE section 1 of 2:");
    expect(labels).toContain("DESKTOP section 1 of 1:");
  });

  it("asks which device each finding is on, and records it", async () => {
    scrapeMock.mockResolvedValue({
      markdown: "Glow Serum $48.",
      viewports: {
        mobile: { tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: false },
        desktop: { tiles: [new Uint8Array([3])], tiles_truncated: false },
      },
    });
    generateMock.mockResolvedValue({
      object: { findings: [{ issue: "Buy button stranded", fix: "Move it up", severity: "warn", viewport: "desktop", section: 2 }] },
    });
    const { check } = await run();
    expect(generateMock.mock.calls[0][1].system).toMatch(/Set `viewport` to the device/i);
    expect(check.findings[0].viewport).toBe("desktop");
    expect(check.findings[0].section).toBe(2);
  });

  // Older rows and any read where the model skipped the field: mobile is the only thing that
  // was ever captured back then, so that is the honest default.
  it("defaults a finding with no device to mobile", async () => {
    scrapeMock.mockResolvedValue({
      markdown: "Glow Serum $48.",
      viewports: {
        mobile: { tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: false },
        desktop: { tiles: [new Uint8Array([3])], tiles_truncated: false },
      },
    });
    generateMock.mockResolvedValue({ object: { findings: [{ issue: "x", fix: "y", severity: "warn", section: 1 }] } });
    const { check } = await run();
    expect(check.findings[0].viewport).toBe("mobile");
  });

  it("forbids layout claims when no screenshot came back", async () => {
    scrapeMock.mockResolvedValue({ markdown: "Glow Serum $48.", viewports: {} });
    await run();
    expect(generateMock.mock.calls[0][1].system).toMatch(/CANNOT see the layout/i);
  });

  it("raises nothing when the model call dies, and does NOT claim a clean read it never did", async () => {
    generateMock.mockRejectedValue(new Error("model down"));
    const { notes, check } = await run();
    expect(notes).toEqual([]);
    expect(check.status).toBe("unjudged");
  });
});

describe("vision is an enhancement, not a dependency", () => {
  // The first dogfood failed exactly here: the vision call 400'd, the router treats a 400 as a
  // request error rather than something to retry on the next model, and the whole check gave up
  // with "couldn't finish reading it". The text read would have worked fine.
  beforeEach(() => {
    scrapeMock.mockResolvedValue({
      markdown: "Glow Serum $48. Add to cart.",
      viewports: {
        mobile: { tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: false },
        desktop: { tiles: [new Uint8Array([3])], tiles_truncated: false },
      },
    });
  });

  it("falls back to a TEXT read when the vision call is rejected", async () => {
    generateMock
      .mockRejectedValueOnce(new Error("400 invalid schema"))
      .mockResolvedValueOnce({ object: { findings: [{ issue: "No price", fix: "Show it", severity: "warn" }] } });

    const { notes, check } = await run();
    expect(check.status).toBe("issues");
    expect(notes).toHaveLength(1);

    // Second attempt carried NO images and told the model it cannot judge layout.
    const [, second] = generateMock.mock.calls;
    expect(second[1].messages[0].content.filter((p) => p.type === "image")).toHaveLength(0);
    expect(second[1].system).toMatch(/CANNOT see the layout/i);
  });

  it("only gives up when the text read dies too", async () => {
    generateMock.mockRejectedValue(new Error("everything is down"));
    const { check } = await run();
    expect(check.status).toBe("unjudged");
    expect(generateMock).toHaveBeenCalledTimes(2);
  });

  it("does not retry when the first read succeeded", async () => {
    generateMock.mockResolvedValue({ object: { findings: [] } });
    await run();
    expect(generateMock).toHaveBeenCalledTimes(1);
  });

  it("goes straight to the text read when no screenshot came back", async () => {
    scrapeMock.mockResolvedValue({ markdown: "Glow Serum $48.", viewports: {} });
    generateMock.mockResolvedValue({ object: { findings: [] } });
    await run();
    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(generateMock.mock.calls[0][0]).toBe("fast");
  });
});

/**
 * Owners point campaign after campaign at the same page. Re-reading an unchanged one buys a
 * second copy of an answer Blot already has, at two paid screenshot fetches and a vision call
 * per build. The reuse is only safe because it re-fetches the page's TEXT first, so what these
 * tests really pin down is that Blot never SAYS it looked when it didn't.
 */
describe("reusing an earlier clean read", () => {
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const priorClean = {
    url: "https://shop.com/serum",
    status: "clean",
    checked_at: yesterday,
    content_hash: "hash-v1",
    findings: [],
  };
  const withOwner = (over = {}) => run({ supabase: {}, userId: "u1", ...over });

  it("skips the screenshot fetch and the model entirely when the page reads the same", async () => {
    priorMock.mockResolvedValue(priorClean);
    const { notes, check } = await withOwner();

    expect(check.status).toBe("clean");
    expect(check.reused).toBe(true);
    // The date stays the date Blot actually read the page. Stamping today's would erase the one
    // fact the owner needs to judge the answer.
    expect(check.checked_at).toBe(yesterday);
    expect(notes).toEqual([]);
    expect(generateMock).not.toHaveBeenCalled();
    // One fetch, and a text-only one: no screenshot rendered for a page nobody is going to view.
    expect(scrapeMock).toHaveBeenCalledTimes(1);
    expect(scrapeMock).toHaveBeenCalledWith("https://shop.com/serum", { viewports: ["mobile"], screenshots: false });
  });

  it("reads the page properly again the moment its wording changes", async () => {
    priorMock.mockResolvedValue(priorClean);
    scrapeMock.mockResolvedValue({ markdown: "Glow Serum $39 now.", content_hash: "hash-v2" });

    const { check } = await withOwner();
    expect(check.reused).toBeUndefined();
    expect(generateMock).toHaveBeenCalledTimes(1);
    expect(scrapeMock).toHaveBeenCalledTimes(2); // the probe, then the real read
  });

  it("never reuses a read that found something, even on an unchanged page", async () => {
    priorMock.mockResolvedValue({ ...priorClean, status: "issues", findings: [{ issue: "i", fix: "f" }] });
    const { check } = await withOwner();
    expect(check.reused).toBeUndefined();
    expect(generateMock).toHaveBeenCalledTimes(1);
  });

  // A probe that can't reach the page proves nothing about it. The full read then reports the
  // failure honestly instead of the old verdict standing in for it.
  it("reads fresh when the freshness probe fails", async () => {
    priorMock.mockResolvedValue(priorClean);
    scrapeMock.mockRejectedValueOnce(new Error("timeout"));
    const { check } = await withOwner();
    expect(check.status).toBe("clean");
    expect(check.reused).toBeUndefined();
  });

  it("stamps the hash on a fresh read so the NEXT build has something to compare", async () => {
    const { check } = await withOwner();
    expect(check.content_hash).toBe("hash-v1");
  });

  // Every caller that doesn't hand over a client keeps the old behavior exactly.
  it("always reads fresh when there is no way to look up a prior check", async () => {
    const { check } = await run();
    expect(check.reused).toBeUndefined();
    expect(scrapeMock).toHaveBeenCalledTimes(1);
    expect(scrapeMock).toHaveBeenCalledWith("https://shop.com/serum");
  });
});
