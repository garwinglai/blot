import { describe, it, expect } from "vitest";
import {
  annotateMessageWithImages,
  enrichHistoryWithImages,
  findLatestGeneratedImageUrl,
  annotateReferenceableImages,
} from "../imageAnnotations";

describe("annotateMessageWithImages", () => {
  it("returns content unchanged when no images", () => {
    expect(annotateMessageWithImages("hi", [])).toBe("hi");
    expect(annotateMessageWithImages("hi", undefined)).toBe("hi");
  });

  it("appends image URLs numbered to match the picker row", () => {
    const out = annotateMessageWithImages("remove the bg", ["https://x/a.png"]);
    expect(out).toContain("remove the bg");
    expect(out).toContain("https://x/a.png");
    expect(out).toContain("image 1");
  });

  it("numbers images by position so 'image 2' resolves to the second", () => {
    const out = annotateMessageWithImages("compare these", [
      "https://x/a.png",
      "https://x/b.png",
    ]);
    expect(out).toContain("image 1: https://x/a.png");
    expect(out).toContain("image 2: https://x/b.png");
  });

  it("keeps the @product name alongside the number when available", () => {
    const out = annotateMessageWithImages(
      "edit this",
      ["https://x/a.png"],
      [{ url: "https://x/a.png", imageName: "PetBed" }],
    );
    expect(out).toContain("image 1 (@PetBed): https://x/a.png");
  });

  it("surfaces the asset id + the bind hint so build_campaign can map the image", () => {
    const out = annotateMessageWithImages(
      "use this as one of my ads",
      ["https://x/a.png"],
      [{ url: "https://x/a.png", assetId: "abc-123" }],
    );
    expect(out).toContain("[asset abc-123]");
    expect(out).toContain("asset_mapping");
    expect(out).toContain("drop_in");
  });

  it("omits the bind hint when no image carries an asset id", () => {
    const out = annotateMessageWithImages("remove the bg", ["https://x/a.png"]);
    expect(out).not.toContain("[asset ");
    expect(out).not.toContain("asset_mapping");
  });

  it("labels a Research reference ad and tells the model how to map it", () => {
    // A reference has no asset id BY DESIGN. Unlabelled, the missing id read as
    // an oversight and the model left the reference out of asset_mapping — the
    // ad then built from scratch and the user got a creative they never asked for.
    const out = annotateMessageWithImages(
      "copy this ad for the second one",
      ["https://x/ref.png"],
      [{ url: "https://x/ref.png", imageName: "Serena-Morgan.jpg", isReference: true }],
    );
    expect(out).toContain("REFERENCE AD from Research");
    expect(out).toContain('source: "reference"');
    expect(out).not.toContain("[asset ");
  });

  it("labels a reference and a library image in the same message", () => {
    const out = annotateMessageWithImages(
      "copy this one, run that one",
      ["https://x/ref.png", "https://x/mine.png"],
      [
        { url: "https://x/ref.png", isReference: true },
        { url: "https://x/mine.png", assetId: "abc-123" },
      ],
    );
    expect(out).toContain("REFERENCE AD from Research");
    expect(out).toContain("[asset abc-123]");
    expect(out).toContain("replicate");
  });
});

describe("enrichHistoryWithImages", () => {
  it("appends image URLs to prior user messages that had them", () => {
    const out = enrichHistoryWithImages([
      { role: "user", content: "look at this", metadata: { image_urls: ["https://x/p.png"] } },
      { role: "assistant", content: "ok" },
    ]);
    expect(out[0].content).toContain("https://x/p.png");
    expect(out[1]).toEqual({ role: "assistant", content: "ok" });
  });

  it("passes through messages without images and strips metadata", () => {
    const out = enrichHistoryWithImages([{ role: "user", content: "hi", metadata: { foo: 1 } }]);
    expect(out[0]).toEqual({ role: "user", content: "hi" });
  });

  it("carries the REFERENCE flag into history — the build turn's only signal", () => {
    // The user drags the ad in on one turn and says "build it" on another. By
    // build time nothing is attached to the current message, so if the role
    // doesn't survive here the model sees a bare url and generates from scratch.
    const out = enrichHistoryWithImages([
      {
        role: "user",
        content: "copy this ad",
        metadata: { image_urls: ["https://x/ref.png", "https://x/mine.png"], reference_image_urls: ["https://x/ref.png"] },
      },
    ]);
    expect(out[0].content).toContain("image 1 [REFERENCE AD from Research]: https://x/ref.png");
    expect(out[0].content).toContain("image 2: https://x/mine.png");
    expect(out[0].content).toContain('source: "reference"');
  });

  it("adds no reference hint when none were flagged", () => {
    const out = enrichHistoryWithImages([
      { role: "user", content: "here", metadata: { image_urls: ["https://x/p.png"] } },
    ]);
    expect(out[0].content).not.toContain("REFERENCE AD");
  });
});

describe("findLatestGeneratedImageUrl", () => {
  it("returns the newest generated image URL across assistant turns", () => {
    const url = findLatestGeneratedImageUrl([
      { role: "assistant", metadata: { generated_images: [{ url: "https://x/old.png" }] } },
      { role: "user", content: "again" },
      { role: "assistant", metadata: { generated_images: [{ url: "https://x/new.png" }] } },
    ]);
    expect(url).toBe("https://x/new.png");
  });

  it("returns null when nothing was generated", () => {
    expect(findLatestGeneratedImageUrl([{ role: "assistant", content: "hi" }])).toBeNull();
    expect(findLatestGeneratedImageUrl([])).toBeNull();
  });
});

describe("annotateReferenceableImages", () => {
  it("returns content unchanged when no refs", () => {
    expect(annotateReferenceableImages("hi", {})).toBe("hi");
    expect(annotateReferenceableImages("hi", { assets: [], latestGeneratedUrl: null })).toBe("hi");
  });

  it("surfaces #-mentioned asset URLs for image tools", () => {
    const out = annotateReferenceableImages("upscale this", {
      assets: [{ label: "LeoBed.jpg", url: "https://x/leo.jpg" }],
    });
    expect(out).toContain("#LeoBed.jpg: https://x/leo.jpg");
    expect(out).toContain("upscale_image");
  });

  it("surfaces the latest creative as the default edit target for bare references", () => {
    const out = annotateReferenceableImages("make it warmer", {
      latestGeneratedUrl: "https://x/gen.png",
    });
    expect(out).toContain("the ad you just made");
    expect(out).toContain("https://x/gen.png");
    // carries the rule that "the ad"/"it"/"this" means the generated creative
    expect(out).toContain('"the ad"');
  });

  it("omits the edit-target rule when there is no generated creative yet", () => {
    const out = annotateReferenceableImages("upscale #logo", {
      assets: [{ label: "logo", url: "https://x/logo.png" }],
    });
    expect(out).toContain("#logo: https://x/logo.png");
    expect(out).not.toContain("the ad you just made");
  });
});
