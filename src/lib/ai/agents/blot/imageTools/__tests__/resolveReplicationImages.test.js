import { describe, it, expect } from "vitest";
import { resolveReplicationImages } from "../resolveReplicationImages";

const REF = "https://cdn/competitor-ad.jpg";
const PRODUCT = "https://cdn/my-product.jpg";
const OTHER = "https://cdn/something-else.jpg";

const userMsg = (metadata) => ({ role: "user", content: "", metadata });

describe("resolveReplicationImages", () => {
  it("uses the composer's reference flag from THIS turn", () => {
    const out = resolveReplicationImages({
      imageUrls: [REF],
      referenceImageUrls: [REF],
      productImages: [{ url: PRODUCT, label: "Snowboard" }],
    });
    expect(out).toMatchObject({ reference: REF, elements: [PRODUCT], ambiguous: false });
  });

  it("recovers the reference from history after the exact/similar question", () => {
    // The whole point: the ad was dragged in on turn 1, the user answers "exact"
    // on turn 2 with nothing attached. The role must survive that gap.
    const out = resolveReplicationImages({
      history: [userMsg({ image_urls: [REF], reference_image_urls: [REF] })],
      imageUrls: [],
      productImages: [{ url: PRODUCT, label: "Snowboard" }],
    });
    expect(out.reference).toBe(REF);
    expect(out.elements).toEqual([PRODUCT]);
    expect(out.ambiguous).toBe(false);
  });

  it("never lets an @-mentioned product become the reference", () => {
    const out = resolveReplicationImages({
      history: [userMsg({ image_urls: [REF], reference_image_urls: [REF] })],
      productImages: [{ url: PRODUCT, label: "Snowboard" }],
    });
    expect(out.reference).not.toBe(PRODUCT);
    expect(out.elements).toContain(PRODUCT);
  });

  it("prefers the newest flagged reference when the user has replaced it", () => {
    const NEWER = "https://cdn/second-competitor-ad.jpg";
    const out = resolveReplicationImages({
      history: [
        userMsg({ image_urls: [REF], reference_image_urls: [REF] }),
        userMsg({ image_urls: [NEWER], reference_image_urls: [NEWER] }),
      ],
      productImages: [{ url: PRODUCT }],
    });
    expect(out.reference).toBe(NEWER);
  });

  it("resolves one unflagged image against a product without guessing", () => {
    // Only one candidate and a known product — the roles are forced, not guessed.
    const out = resolveReplicationImages({
      imageUrls: [REF],
      productImages: [{ url: PRODUCT, label: "Snowboard" }],
    });
    expect(out).toMatchObject({ reference: REF, elements: [PRODUCT], ambiguous: false });
  });

  it("ASKS rather than guessing when two images are #-mentioned with no flag", () => {
    // The case the user called out: both referenced by hashtag, so position is
    // meaningless. Guessing here builds their ad around a competitor's product.
    const out = resolveReplicationImages({
      imageUrls: [REF, OTHER],
      productImages: [],
    });
    expect(out.ambiguous).toBe(true);
    expect(out.reference).toBeNull();
    expect(out.elements).toEqual([]);
    expect(out.candidates).toHaveLength(2);
  });

  it("labels candidates in human terms so Blot can ask a real question", () => {
    const out = resolveReplicationImages({
      imageUrls: [OTHER],
      productImages: [{ url: PRODUCT, label: "Snowboard" }],
      // two unflagged shares + a product → still ambiguous
      history: [userMsg({ image_urls: [REF] })],
    });
    expect(out.ambiguous).toBe(true);
    expect(out.candidates.some((c) => c.label.includes("@Snowboard"))).toBe(true);
    expect(out.candidates.some((c) => c.label.includes("image you shared"))).toBe(true);
  });

  it("is ambiguous with nothing to work from", () => {
    const out = resolveReplicationImages({});
    expect(out.ambiguous).toBe(true);
    expect(out.reference).toBeNull();
  });

  it("falls back to other shared images when no product was mentioned", () => {
    const out = resolveReplicationImages({
      history: [userMsg({ image_urls: [REF, OTHER], reference_image_urls: [REF] })],
      productImages: [],
    });
    expect(out.reference).toBe(REF);
    expect(out.elements).toEqual([OTHER]); // the reference never doubles as an element
  });

  it("does not list the reference among the elements", () => {
    const out = resolveReplicationImages({
      imageUrls: [REF, PRODUCT],
      referenceImageUrls: [REF],
      productImages: [],
    });
    expect(out.elements).not.toContain(REF);
  });
});
