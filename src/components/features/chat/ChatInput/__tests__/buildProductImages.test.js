import { describe, it, expect } from "vitest";
import { buildProductImages } from "../buildProductImages";

describe("buildProductImages", () => {
  it("carries the asset id for a library image", () => {
    const out = buildProductImages([
      { id: "a1b2-uuid", url: "https://store/a.png", name: "hero.png" },
    ]);
    expect(out).toEqual([
      { url: "https://store/a.png", imageName: "hero.png", assetId: "a1b2-uuid" },
    ]);
  });

  it("omits assetId entirely for a reference image", () => {
    const out = buildProductImages([
      { id: "ref:1234", url: "https://store/ref.jpg", name: "Meowant.jpg", isReference: true },
    ]);
    expect(out).toEqual([
      { url: "https://store/ref.jpg", imageName: "Meowant.jpg", isReference: true },
    ]);
    // Not just undefined — the key must be absent so the server's
    // `typeof id === "string"` filter never sees a synthetic row id.
    expect("assetId" in out[0]).toBe(false);
  });

  it("marks a reference explicitly rather than leaving it to be inferred", () => {
    // The server persists this flag onto the message so a later turn can still
    // tell the competitor ad apart from the user's own product. Inferring it
    // from the missing assetId would break the moment anything else omits one.
    const [ref] = buildProductImages([
      { id: "ref:1", url: "https://store/ref.jpg", name: "comp.jpg", isReference: true },
    ]);
    expect(ref.isReference).toBe(true);
    const [own] = buildProductImages([
      { id: "real-uuid", url: "https://store/mine.png", name: "mine.png" },
    ]);
    expect("isReference" in own).toBe(false);
  });

  it("keeps pick order when references and library images are mixed", () => {
    const out = buildProductImages([
      { id: "ref:9", url: "https://store/ref.jpg", name: "comp.jpg", isReference: true },
      { id: "real-uuid", url: "https://store/mine.png", name: "mine.png" },
    ]);
    expect(out.map((i) => i.assetId)).toEqual([undefined, "real-uuid"]);
    expect(out.map((i) => i.imageName)).toEqual(["comp.jpg", "mine.png"]);
  });

  it("falls back to a generic name and tolerates empty input", () => {
    expect(buildProductImages([{ id: "x", url: "https://store/x.png" }])[0].imageName).toBe("Image");
    expect(buildProductImages()).toEqual([]);
    expect(buildProductImages(null)).toEqual([]);
  });
});
