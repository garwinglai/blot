/**
 * Where a carousel comes in: the campaign writer marks an ad, the mark rides in its design to the
 * build angle, and only while the switch is on (2026-10-03).
 */
import { describe, it, expect, vi, afterEach } from "vitest";

afterEach(() => { vi.unstubAllEnvs(); vi.resetModules(); });

describe("the campaign writer's carousel mark", () => {
  it("is offered only while the switch is on", async () => {
    vi.stubEnv("CAROUSEL_ADS_ENABLED", "true");
    const on = await import("../../ideaSchema");
    expect(Object.keys(on.ideasInputSchema.shape.ads.element.shape)).toContain("carousel");
    expect(Object.keys(on.chatIdeasSchema(1).shape.ads.element.shape)).not.toContain("carousel");
    vi.resetModules(); vi.stubEnv("CAROUSEL_ADS_ENABLED", "false");
    const off = await import("../../ideaSchema");
    expect(Object.keys(off.ideasInputSchema.shape.ads.element.shape)).not.toContain("carousel");
  });

  it("rides in the design, and the build reads it as a carousel only with the switch on", async () => {
    const { ideaToConcept } = await import("../../ideasToMenu");
    expect(ideaToConcept({ picture: "p", render: "photo", photo: "x", carousel: true }).design.carousel).toBe(true);
    expect(ideaToConcept({ picture: "p", render: "photo", photo: "x" }).design.carousel).toBeUndefined();
    vi.stubEnv("CAROUSEL_ADS_ENABLED", "false");
    const { resolveBuildableFormat } = await import("@/lib/ads/creative/videoAdsEnabled");
    expect(resolveBuildableFormat("carousel")).toBe("image");
    vi.resetModules(); vi.stubEnv("CAROUSEL_ADS_ENABLED", "true");
    const on = await import("@/lib/ads/creative/videoAdsEnabled");
    expect(on.resolveBuildableFormat("carousel")).toBe("carousel");
  });
});
