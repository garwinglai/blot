/**
 * The preview route's load-bearing property is that it takes a LEDGER ITEM, not a URL — so an
 * authenticated user can't point it at anything they like and use Blot as a scraping proxy. The
 * URL always comes from a row Blot itself wrote, scoped to that user.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const getAuthUser = vi.fn();
const scrapeLandingPage = vi.fn();
const maybeSingle = vi.fn();

vi.mock("@/lib/utils/withAuth", () => ({ getAuthUser: (...a) => getAuthUser(...a) }));
// The credit gate. Stubbed to "has credits" for the suite below, which is about WHICH url gets
// fetched — but it is a real gate on this route now (a scrape costs us Firecrawl pages and this
// is the one path with no LLM call behind it to bill), so it gets its own tests further down.
const outOfCreditsResponse = vi.fn();
vi.mock("@/lib/billing/creditGate", () => ({
  outOfCreditsResponse: (...a) => outOfCreditsResponse(...a),
}));
vi.mock("@/services/analysis/onDemand/landingPage", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, scrapeLandingPage: (...a) => scrapeLandingPage(...a) };
});
// The viewer gets ONE continuous image, not the model's tiles. Stubbed here because rendering it
// means fetching and resizing a real screenshot; what this suite is about is WHICH url gets there.
const renderFullPage = vi.fn();
vi.mock("@/services/analysis/onDemand/imageBytes", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, renderFullPage: (...a) => renderFullPage(...a) };
});

process.env.PAGE_PASS_SECRET = process.env.PAGE_PASS_SECRET || "test-signing-secret";

const { POST } = await import("../route");
const { signPagePass } = await import("@/services/analysis/onDemand/pagePass");

const eq = vi.fn(() => ({ eq, maybeSingle }));
const supabase = { from: () => ({ select: () => ({ eq, maybeSingle }) }) };
const req = (body) => ({ json: async () => body });

beforeEach(() => {
  vi.clearAllMocks();
  outOfCreditsResponse.mockResolvedValue(null); // null = the user can pay for this
  getAuthUser.mockResolvedValue({ user: { id: "u1" }, supabase });
  maybeSingle.mockResolvedValue({ data: { signal_data: { page_url: "https://shop.com/serum", page_section: 2 } } });
  scrapeLandingPage.mockResolvedValue({
    viewports: {
      mobile: { screenshot_url: "https://shot.example/m.png", tiles: [], tiles_truncated: false },
      desktop: { screenshot_url: "https://shot.example/d.png", tiles: [], tiles_truncated: false },
    },
  });
  renderFullPage.mockImplementation(async (_url, viewport) =>
    viewport === "desktop"
      ? { data: new Uint8Array([9]), width: 1024, height: 3200, sectionHeight: 640, truncated: false }
      : { data: new Uint8Array([1, 2, 3]), width: 640, height: 4032, sectionHeight: 1344, truncated: false });
});

describe("auth + input", () => {
  it("401s an unauthenticated caller", async () => {
    getAuthUser.mockResolvedValue({ user: null, error: "nope" });
    expect((await POST(req({ itemId: "i1" }))).status).toBe(401);
  });

  it("400s with no itemId, planId or pass", async () => {
    expect((await POST(req({}))).status).toBe(400);
  });

  it("404s an item that isn't this user's", async () => {
    maybeSingle.mockResolvedValue({ data: null });
    expect((await POST(req({ itemId: "someone-elses" }))).status).toBe(404);
    expect(scrapeLandingPage).not.toHaveBeenCalled();
  });
});

// Every other Firecrawl path in the app is braked by the metered LLM read that follows the scrape:
// burn your credits and the scraping stops with them. This route renders an image for a human and
// calls no model, so before the gate it was the one place a user at zero credits could still spend
// our Firecrawl budget, indefinitely.
describe("it will not scrape for a user who cannot pay for it", () => {
  it("returns the gate's 402 and never reaches Firecrawl", async () => {
    const { NextResponse } = await import("next/server");
    outOfCreditsResponse.mockResolvedValue(
      NextResponse.json({ error: "out_of_credits" }, { status: 402 }),
    );
    const res = await POST(req({ itemId: "i1" }));
    expect(res.status).toBe(402);
    expect(scrapeLandingPage).not.toHaveBeenCalled();
  });

  it("gates on the caller's own id, not one from the body", async () => {
    await POST(req({ itemId: "i1", userId: "someone-richer" }));
    expect(outOfCreditsResponse).toHaveBeenCalledWith("u1", supabase);
  });
});

describe("it will not fetch anything the caller names", () => {
  it("ignores a url in the request body and uses the row's recorded page", async () => {
    await POST(req({ itemId: "i1", url: "https://evil.com/exfil" }));
    expect(scrapeLandingPage).toHaveBeenCalledWith("https://shop.com/serum");
  });

  it("refuses an internal address even if one got onto the row (SSRF backstop)", async () => {
    maybeSingle.mockResolvedValue({ data: { signal_data: { page_url: "http://169.254.169.254/latest/meta-data" } } });
    expect((await POST(req({ itemId: "i1" }))).status).toBe(400);
    expect(scrapeLandingPage).not.toHaveBeenCalled();
  });

  it("400s a finding with no page on it", async () => {
    maybeSingle.mockResolvedValue({ data: { signal_data: {} } });
    expect((await POST(req({ itemId: "i1" }))).status).toBe(400);
  });
});

// Chat has no owned row to name: the assistant message is still persisting in the background
// when the card first renders. A signed pass carries the proof instead, so the client still never
// names a URL — it hands back one this server signed for this user.
describe("the chat path: a signed pass instead of a row", () => {
  it("opens the page the pass was signed for, with no DB lookup at all", async () => {
    const res = await POST(req({ pass: signPagePass("https://shop.com/serum", "u1") }));
    expect(res.status).toBe(200);
    expect(scrapeLandingPage).toHaveBeenCalledWith("https://shop.com/serum");
    expect(maybeSingle).not.toHaveBeenCalled();
  });

  it("403s a pass signed for a different user", async () => {
    const res = await POST(req({ pass: signPagePass("https://shop.com/serum", "someone-else") }));
    expect(res.status).toBe(403);
    expect(scrapeLandingPage).not.toHaveBeenCalled();
  });

  it("403s a forged pass rather than fetching what it claims", async () => {
    const res = await POST(req({ pass: "aGVsbG8.notasignature" }));
    expect(res.status).toBe(403);
    expect(scrapeLandingPage).not.toHaveBeenCalled();
  });

  // The pass proves Blot opened it; it does not make an internal address safe to fetch.
  it("still refuses an internal address inside a validly-signed pass", async () => {
    const res = await POST(req({ pass: signPagePass("http://169.254.169.254/latest/meta-data", "u1") }));
    expect(res.status).toBe(400);
    expect(scrapeLandingPage).not.toHaveBeenCalled();
  });
});

describe("the page it returns", () => {
  it("returns each device as one whole image, with what the viewer needs to place a section", async () => {
    const body = await (await POST(req({ itemId: "i1" }))).json();
    expect(body.url).toBe("https://shop.com/serum");
    expect(Object.keys(body.views).sort()).toEqual(["desktop", "mobile"]);
    expect(body.views.mobile.src).toMatch(/^data:image\/jpeg;base64,/);

    // Without these the viewer can't turn "section 3" into a scroll position on that image, and
    // the two devices measure a screen differently — a phone screen is tall, a desktop one wide.
    expect(body.views.mobile).toMatchObject({ width: 640, height: 4032, sectionHeight: 1344 });
    expect(body.views.desktop).toMatchObject({ width: 1024, height: 3200, sectionHeight: 640 });
  });

  it("still shows the phone when only the desktop capture failed", async () => {
    renderFullPage.mockImplementation(async (_url, viewport) =>
      viewport === "desktop" ? null : { data: new Uint8Array([1]), width: 640, height: 4032, sectionHeight: 1344, truncated: false });
    const body = await (await POST(req({ itemId: "i1" }))).json();
    expect(Object.keys(body.views)).toEqual(["mobile"]);
  });

  it("502s when neither device gave back a screenshot to show", async () => {
    renderFullPage.mockResolvedValue(null);
    expect((await POST(req({ itemId: "i1" }))).status).toBe(502);
  });

  it("502s with a plain-language reason when the page won't open", async () => {
    scrapeLandingPage.mockRejectedValue(new Error("timeout"));
    const res = await POST(req({ itemId: "i1" }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/block automated visits/i);
  });

});

describe("addressing by PLAN, for a pre-launch finding", () => {
  it("resolves the page off the plan the owner owns", async () => {
    maybeSingle.mockResolvedValue({
      data: { plan_data: { destination_check: { url: "https://shop.com/serum", status: "issues" } } },
    });
    const body = await (await POST(req({ planId: "p1" }))).json();
    expect(scrapeLandingPage).toHaveBeenCalledWith("https://shop.com/serum");
    expect(body.views.mobile.src).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("404s a plan that isn't this user's", async () => {
    maybeSingle.mockResolvedValue({ data: null });
    expect((await POST(req({ planId: "someone-elses" }))).status).toBe(404);
    expect(scrapeLandingPage).not.toHaveBeenCalled();
  });

  it("400s a plan whose page was never checked", async () => {
    maybeSingle.mockResolvedValue({ data: { plan_data: {} } });
    expect((await POST(req({ planId: "p1" }))).status).toBe(400);
  });

  it("400s when neither an item nor a plan is named", async () => {
    expect((await POST(req({}))).status).toBe(400);
  });

  it("still ignores a url in the body on the plan path too", async () => {
    maybeSingle.mockResolvedValue({
      data: { plan_data: { destination_check: { url: "https://shop.com/serum" } } },
    });
    await POST(req({ planId: "p1", url: "https://evil.com/exfil" }));
    expect(scrapeLandingPage).toHaveBeenCalledWith("https://shop.com/serum");
  });
});
