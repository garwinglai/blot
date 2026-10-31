/**
 * The images step: where each chosen concept's picture comes from, per ad, in any mix.
 */
import { describe, it, expect } from "vitest";
import { imagesAsked, imagesSettled, saidGenerateAll, GENERATE_ALL_TEXT, DISCUSS_IMAGES_TEXT } from "../imagesRecord";
import { renderImagesDocument } from "../../prompt/renderImagesDocument";

const concepts = [{ id: "1a", hook: "You paid for clicks." }, { id: "2a", hook: "Your retainer ate the budget." }];

describe("the record", () => {
  const asked = { asked_at: "t", concept_ids: ["1a", "2a"], choices: [] };

  // A new pick is a new question: answers for other concepts do not carry over.
  it("is asked only for these concepts, and settled when every one has a source", () => {
    expect(imagesAsked(asked, concepts)).toBe(true);
    expect(imagesAsked(asked, [concepts[0]])).toBe(false);
    expect(imagesSettled({ ...asked, choices: [{ concept_id: "1a", source: "generate" }] }, concepts)).toBe(false);
    expect(imagesSettled({ ...asked, choices: [{ concept_id: "1a", source: "generate" }, { concept_id: "2a", source: "describe" }] }, concepts)).toBe(true);
  });

  it("matches the tab exactly", () => {
    expect(saidGenerateAll(GENERATE_ALL_TEXT)).toBe(true);
    expect(saidGenerateAll("can blot generate one of them")).toBe(false);
  });
});



describe("the question the owner reads", () => {
  const record = (by) => ({ current: 1, versions: [{ n: 1, concepts }], chosen_at: "t", chosen_version: 1, chosen: concepts, chosen_by: by });

  // Owner call 2026-10-28: say back the ads they chose, then talk the pictures through or have Blot make them.
  it("opens on the ads they chose, then offers to discuss the pictures or have Blot make them", () => {
    const doc = renderImagesDocument({ concepts: record("owner"), sharedCount: 2 });
    expect(doc.indexOf("Here are the 2 ads you chose to test:")).toBe(0);
    expect(doc).toContain("2. **Your retainer ate the budget.**");
    expect(doc).toContain("**Want to talk through the pictures together, or have me make them and build the campaign?**");
    expect(doc.indexOf("Want to talk through")).toBeGreaterThan(doc.indexOf("2. **"));
    expect(doc).toContain("You've already shared 2 pictures");
    expect(doc).toContain(`(/action/say?text=${encodeURIComponent(DISCUSS_IMAGES_TEXT)})`);
    expect(doc.trim().endsWith(`(/action/say?text=${encodeURIComponent(GENERATE_ALL_TEXT)})`)).toBe(true);
    expect(doc).not.toMatch(/[—;]/);
  });

  it("says Blot picked when it did", () => {
    expect(renderImagesDocument({ concepts: record("blot") })).toContain("Here are the 2 ads I'd run:");
  });
});


// Dogfood 2026-10-30: the picture they already run as their own ad was counted as one still to place.
describe("pictures still to place", () => {
  it("leaves out a picture already running as their own ad", async () => {
    const { unplacedShared } = await import("../../ownAds/ownAdsRecord");
    const research = { sections: { creatives: { shared: [{ asset_id: "a1" }, { asset_id: "a2" }] } } };
    const ownAds = { answer: "shared", items: [{ key: "a1", source: "own_ad", asset_id: "a1" }] };
    expect(unplacedShared(research, ownAds).map((c) => c.asset_id)).toEqual(["a2"]);
    expect(unplacedShared(research, null)).toHaveLength(2);
  });
});
