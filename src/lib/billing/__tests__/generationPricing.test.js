import { describe, it, expect } from "vitest";
import {
  GEN_COSTS_USD, GEN_COST_SCALING, costUsdForGeneration, creditsForGeneration,
} from "../creditConfig";
import { REEL_MODELS, IMAGE_GEN_MODELS } from "@/services/fal/models";

const SEEDANCE = "bytedance/seedance-2.0/image-to-video";
const VEO = "fal-ai/veo3.1/image-to-video";

describe("video bills by length", () => {
  // The composer offers a 5s and a 10s clip. Before this, both billed the same
  // flat per-clip price while the 10s one cost us roughly double to produce.
  it("charges a 10s clip about twice a 5s clip", () => {
    const five = costUsdForGeneration(SEEDANCE, { durationSec: 5 });
    const ten = costUsdForGeneration(SEEDANCE, { durationSec: 10 });
    expect(ten / five).toBeCloseTo(2, 6);
    expect(creditsForGeneration(SEEDANCE, { durationSec: 10 }))
      .toBeGreaterThan(creditsForGeneration(SEEDANCE, { durationSec: 5 }));
  });

  // REEL_SEEDANCE_RESOLUTION is an env switch, so this can change without a
  // deploy and without the slug changing. The price has to follow it.
  it("charges more at a higher resolution", () => {
    const hd = costUsdForGeneration(SEEDANCE, { durationSec: 5, resolution: "1080p" });
    const sd = costUsdForGeneration(SEEDANCE, { durationSec: 5, resolution: "720p" });
    expect(hd).toBeGreaterThan(sd);
  });

  // Veo's shortest clip is 6s, so its verified price is a 6s price. Scaling it
  // from a 5s baseline would overcharge every Veo clip by 20%.
  it("scales each model from its own verified baseline length", () => {
    expect(GEN_COST_SCALING[VEO].baselineSec).toBe(6);
    expect(costUsdForGeneration(VEO, { durationSec: 6 })).toBeCloseTo(GEN_COSTS_USD[VEO], 6);
  });

  it("prices at the baseline when duration is unknown", () => {
    expect(costUsdForGeneration(SEEDANCE)).toBe(GEN_COSTS_USD[SEEDANCE]);
    expect(costUsdForGeneration(SEEDANCE, { durationSec: NaN })).toBe(GEN_COSTS_USD[SEEDANCE]);
  });

  it("leaves image generation flat — it is per image, not per second", () => {
    const slug = IMAGE_GEN_MODELS.nanobanana.slug;
    expect(costUsdForGeneration(slug, { durationSec: 10 })).toBe(costUsdForGeneration(slug));
  });
});

describe("unpriced slugs fail safe", () => {
  // The trap: an env override or a bumped model tier produces a slug that is not
  // a key in GEN_COSTS_USD. Falling back to the image default would bill a $2
  // clip at $0.05.
  it("does not bill an unknown video slug at the image default", () => {
    const unknown = costUsdForGeneration("fal-ai/some-new-video-model", { op: "reel" });
    expect(unknown).toBeGreaterThanOrEqual(Math.min(...Object.values(GEN_COSTS_USD)) * 10);
    expect(unknown).toBeGreaterThan(costUsdForGeneration("fal-ai/some-new-image-model", { op: "edit" }));
  });

  it("still bills at least one credit for anything unknown", () => {
    expect(creditsForGeneration("totally-unknown-slug")).toBeGreaterThan(0);
  });
});

describe("every shipped model slug carries a price", () => {
  // A model reachable from the composer with no GEN_COSTS_USD entry is revenue
  // leaking through the default. This catches adding a model and forgetting.
  it("prices every reel model in the catalog", () => {
    for (const m of Object.values(REEL_MODELS)) {
      expect(GEN_COSTS_USD[m.slug], `${m.label} (${m.slug})`).toBeGreaterThan(0);
    }
  });

  it("prices every image model in the catalog", () => {
    for (const m of Object.values(IMAGE_GEN_MODELS)) {
      expect(GEN_COSTS_USD[m.slug], `${m.label} (${m.slug})`).toBeGreaterThan(0);
    }
  });

  it("gives every priced video slug a duration baseline", () => {
    for (const m of Object.values(REEL_MODELS)) {
      expect(GEN_COST_SCALING[m.slug]?.baselineSec, `${m.label} has no baselineSec`)
        .toBeGreaterThan(0);
    }
  });
});
