import { describe, it, expect } from "vitest";
import { resolveWhatsAppPlacement, PLATFORMS_WITHOUT_WHATSAPP } from "../whatsappPlacement";

describe("resolveWhatsAppPlacement", () => {
  it("keeps Advantage+ when the Page can serve WhatsApp", () => {
    expect(resolveWhatsAppPlacement(true)).toMatchObject({ publisherPlatforms: null, mode: "advantage_plus" });
  });

  it("names the other platforms when the owner says there is no number", () => {
    expect(resolveWhatsAppPlacement(false)).toMatchObject({
      publisherPlatforms: PLATFORMS_WITHOUT_WHATSAPP,
      mode: "manual",
    });
  });

  /**
   * ⚠️ THE BUG THIS REPLACED. The first cut asked Meta whether the Page had a
   * WhatsApp number and read the missing field as "no" — but Meta does not
   * return that field to us at all, so it answered "no" for every account and
   * would have taken every campaign off Advantage+ forever.
   *
   * Unknown now keeps Advantage+. Leaving it is a mode change on every campaign
   * Blot runs; the error it avoids hits only accounts that genuinely have no
   * number, and shows up the moment they open Ads Manager.
   */
  it("keeps Advantage+ when nobody knows, rather than guessing", () => {
    for (const unknown of [null, undefined, "yes", 0, ""]) {
      expect(resolveWhatsAppPlacement(unknown)).toMatchObject({ publisherPlatforms: null, mode: "advantage_plus" });
    }
    expect(resolveWhatsAppPlacement()).toMatchObject({ mode: "advantage_plus" });
  });

  it("always explains itself", () => {
    for (const v of [true, false, null]) {
      expect(resolveWhatsAppPlacement(v).reason).toMatch(/\S/);
    }
  });
});

describe("PLATFORMS_WITHOUT_WHATSAPP", () => {
  // ⚠️ A PLATFORM MISSING HERE IS A SILENT LOSS OF REACH. The first cut left
  // `threads` off and dropped Threads feed along with WhatsApp Status — measured
  // at 29 placements against automatic's 31. With threads it is 30.
  it("keeps every platform Meta serves except WhatsApp", () => {
    expect(PLATFORMS_WITHOUT_WHATSAPP)
      .toEqual(["facebook", "instagram", "audience_network", "messenger", "threads"]);
    expect(PLATFORMS_WITHOUT_WHATSAPP).not.toContain("whatsapp");
  });
});
