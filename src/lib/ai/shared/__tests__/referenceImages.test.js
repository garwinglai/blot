import { describe, it, expect } from "vitest";
import { collectReferenceImageUrls } from "../referenceImages";

const userMsg = (metadata) => ({ role: "user", content: "", metadata });

const REF_A = "https://store.co/u1/references/1_serena.jpg?token=aaa";
const REF_B = "https://store.co/u1/references/2_petcare.jpg?token=bbb";
const OWN = "https://store.co/u1/uploads/product.jpg?token=ccc";

describe("collectReferenceImageUrls — the durable handle for a Research reference ad", () => {
  it("returns this turn's flagged references first", () => {
    expect(collectReferenceImageUrls({ referenceImageUrls: [REF_A] })).toEqual([REF_A]);
  });

  it("finds a reference shared on an EARLIER turn — the whole point", () => {
    // The user drags the ad in on turn 1 and says "build it" on turn 3. By then
    // nothing is attached to the current message, so history is the only source.
    const history = [
      userMsg({ image_urls: [REF_A], reference_image_urls: [REF_A] }),
      userMsg({}),
    ];
    expect(collectReferenceImageUrls({ history })).toEqual([REF_A]);
  });

  it("orders newest-first across turns", () => {
    const history = [
      userMsg({ reference_image_urls: [REF_A] }),
      userMsg({ reference_image_urls: [REF_B] }),
    ];
    expect(collectReferenceImageUrls({ history })).toEqual([REF_B, REF_A]);
  });

  it("ignores the user's OWN images — only flagged references count", () => {
    const history = [userMsg({ image_urls: [OWN, REF_A], reference_image_urls: [REF_A] })];
    expect(collectReferenceImageUrls({ history })).toEqual([REF_A]);
  });

  it("dedups the same reference across turns by storage path, not raw url", () => {
    // Signed tokens rotate; the path is the identity. A duplicate would otherwise
    // eat a slot when build_campaign hands references out in order.
    const resigned = REF_A.replace("token=aaa", "token=zzz");
    const history = [
      userMsg({ reference_image_urls: [REF_A] }),
      userMsg({ reference_image_urls: [resigned] }),
    ];
    expect(collectReferenceImageUrls({ history })).toEqual([resigned]);
  });

  it("returns [] when nothing was flagged", () => {
    expect(collectReferenceImageUrls({ history: [userMsg({ image_urls: [OWN] })] })).toEqual([]);
    expect(collectReferenceImageUrls({})).toEqual([]);
  });

  it("skips assistant messages", () => {
    const history = [{ role: "assistant", metadata: { reference_image_urls: [REF_A] } }];
    expect(collectReferenceImageUrls({ history })).toEqual([]);
  });
});
