import { describe, it, expect, vi, beforeEach } from "vitest";

const request = vi.fn();
vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({ request }),
}));

const { pageCanRunWhatsApp, pagesCanRunWhatsApp, PLATFORMS_WITHOUT_WHATSAPP } = await import("../whatsappPlacement");

beforeEach(() => request.mockReset());

describe("pageCanRunWhatsApp", () => {
  it("says yes when the Page has a number connected", async () => {
    request.mockResolvedValue({ whatsapp_number: "+15551234567" });
    expect(await pageCanRunWhatsApp("tok", "page")).toBe(true);
  });

  it("says no when the Page has none", async () => {
    request.mockResolvedValue({ whatsapp_number: null });
    expect(await pageCanRunWhatsApp("tok", "page")).toBe(false);
  });

  // ⚠️ THE TWO MISTAKES ARE NOT THE SAME SIZE. Leaving WhatsApp Status out costs
  // one placement of thirty-one; leaving it in without a number stops every ad
  // in the campaign. So anything we can't answer lands on "exclude it".
  it("fails toward excluding WhatsApp", async () => {
    request.mockImplementationOnce(() => { throw new Error("page read failed"); });
    expect(await pageCanRunWhatsApp("tok", "page")).toBe(false);
    request.mockResolvedValue({});
    expect(await pageCanRunWhatsApp("tok", "page")).toBe(false);
    expect(await pageCanRunWhatsApp(null, "page")).toBe(false);
    expect(await pageCanRunWhatsApp("tok", null)).toBe(false);
  });
});

describe("pagesCanRunWhatsApp", () => {
  it("answers for every Page in one call", async () => {
    request.mockResolvedValue({ a: { whatsapp_number: "+1555" }, b: {} });
    expect(await pagesCanRunWhatsApp("tok", ["a", "b"])).toEqual({ a: true, b: false });
    expect(request).toHaveBeenCalledTimes(1);
  });

  it("de-duplicates the ids it asks about", async () => {
    request.mockResolvedValue({ a: { whatsapp_number: "+1555" } });
    await pagesCanRunWhatsApp("tok", ["a", "a", null, ""]);
    expect(request.mock.calls[0][1].params.ids).toBe("a");
  });

  it("skips the call entirely when there is nothing to ask about", async () => {
    expect(await pagesCanRunWhatsApp("tok", [])).toEqual({});
    expect(await pagesCanRunWhatsApp(null, ["a"])).toEqual({});
    expect(request).not.toHaveBeenCalled();
  });

  it("fails toward excluding, for every Page asked about", async () => {
    request.mockImplementationOnce(() => { throw new Error("batch read failed"); });
    expect(await pagesCanRunWhatsApp("tok", ["a", "b"])).toEqual({ a: false, b: false });
  });
});

describe("PLATFORMS_WITHOUT_WHATSAPP", () => {
  // ⚠️ A PLATFORM MISSING HERE IS A SILENT LOSS OF REACH. The first cut left
  // `threads` off and dropped Threads feed along with WhatsApp Status — measured
  // at 29 placements against automatic's 31. With threads it is 30, and the only
  // one gone is the one the account cannot serve.
  it("keeps every platform Meta serves except WhatsApp", () => {
    expect(PLATFORMS_WITHOUT_WHATSAPP)
      .toEqual(["facebook", "instagram", "audience_network", "messenger", "threads"]);
    expect(PLATFORMS_WITHOUT_WHATSAPP).not.toContain("whatsapp");
  });
});
