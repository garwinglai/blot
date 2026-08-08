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
vi.mock("@/services/analysis/onDemand/landingPage", async (importOriginal) => {
  const actual = await importOriginal();
  return { ...actual, scrapeLandingPage: (...a) => scrapeLandingPage(...a) };
});

const { POST } = await import("../route");

const eq = vi.fn(() => ({ eq, maybeSingle }));
const supabase = { from: () => ({ select: () => ({ eq, maybeSingle }) }) };
const req = (body) => ({ json: async () => body });

beforeEach(() => {
  vi.clearAllMocks();
  getAuthUser.mockResolvedValue({ user: { id: "u1" }, supabase });
  maybeSingle.mockResolvedValue({ data: { signal_data: { page_url: "https://shop.com/serum", page_section: 2 } } });
  scrapeLandingPage.mockResolvedValue({ tiles: [new Uint8Array([1]), new Uint8Array([2])], tiles_truncated: false });
});

describe("auth + input", () => {
  it("401s an unauthenticated caller", async () => {
    getAuthUser.mockResolvedValue({ user: null, error: "nope" });
    expect((await POST(req({ itemId: "i1" }))).status).toBe(401);
  });

  it("400s with no itemId", async () => {
    expect((await POST(req({}))).status).toBe(400);
  });

  it("404s an item that isn't this user's", async () => {
    maybeSingle.mockResolvedValue({ data: null });
    expect((await POST(req({ itemId: "someone-elses" }))).status).toBe(404);
    expect(scrapeLandingPage).not.toHaveBeenCalled();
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

describe("the page it returns", () => {
  it("returns the sections as data URIs the modal can stack", async () => {
    const body = await (await POST(req({ itemId: "i1" }))).json();
    expect(body.url).toBe("https://shop.com/serum");
    expect(body.sections).toHaveLength(2);
    expect(body.sections[0]).toMatch(/^data:image\/jpeg;base64,/);
  });

  it("502s with a plain-language reason when the page won't open", async () => {
    scrapeLandingPage.mockRejectedValue(new Error("timeout"));
    const res = await POST(req({ itemId: "i1" }));
    expect(res.status).toBe(502);
    expect((await res.json()).error).toMatch(/block automated visits/i);
  });

  it("502s when the page came back with no screenshot", async () => {
    scrapeLandingPage.mockResolvedValue({ tiles: [] });
    expect((await POST(req({ itemId: "i1" }))).status).toBe(502);
  });
});

describe("addressing by PLAN, for a pre-launch finding", () => {
  it("resolves the page off the plan the owner owns", async () => {
    maybeSingle.mockResolvedValue({
      data: { plan_data: { destination_check: { url: "https://shop.com/serum", status: "issues" } } },
    });
    const body = await (await POST(req({ planId: "p1" }))).json();
    expect(scrapeLandingPage).toHaveBeenCalledWith("https://shop.com/serum");
    expect(body.sections).toHaveLength(2);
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
