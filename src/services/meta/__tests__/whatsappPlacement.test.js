import { describe, it, expect, vi, beforeEach } from "vitest";

const request = vi.fn();
vi.mock("@/services/integrations/meta", () => ({
  createMetaClient: () => ({ request }),
}));

const { pageCanRunWhatsApp, PLATFORMS_WITHOUT_WHATSAPP } = await import("../whatsappPlacement");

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
    request.mockRejectedValue(new Error("(#200) permissions"));
    expect(await pageCanRunWhatsApp("tok", "page")).toBe(false);
    request.mockResolvedValue({});
    expect(await pageCanRunWhatsApp("tok", "page")).toBe(false);
    expect(await pageCanRunWhatsApp(null, "page")).toBe(false);
    expect(await pageCanRunWhatsApp("tok", null)).toBe(false);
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
