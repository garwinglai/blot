import { describe, it, expect } from "vitest";
import { repeatsAnAd, saysTheSame, madeParts } from "../repeatsAnAd";

const made = ['- Every morning your optimizations are waiting: "Your ad fixes, ready before coffee"', '- ai that runs your adds: "You ask. It builds the campaign."'];

describe("repeatsAnAd", () => {
  it("catches new words for an ad the campaign already has (trial 2026-10-02)", () => {
    const faults = repeatsAnAd([{ argument: "Agencies turned you away", on_image_words: "Too small for them. Not for this." }, { argument: "Tell it in a chat and it builds the campaign", on_image_words: "You ask. It builds. You approve." }], made);
    expect(faults).toHaveLength(1);
    expect(faults[0]).toMatch(/^Idea 2 .*You ask\. It builds the campaign\./);
  });

  it("lets a different bet through, including one with no words on the image", () => {
    const travel = ['- All-day comfort that doesn\'t quit: "Still comfortable at 6pm."', '- The one sneaker that goes with everything: "Jeans. Shorts. Travel days."'];
    expect(repeatsAnAd([{ argument: "One pair handles the whole trip", on_image_words: "One pair. Whole trip." }, { argument: "Washable", on_image_words: "" }], travel)).toEqual([]);
  });

  it("reads an already-made line and never matches on one shared word", () => {
    expect(madeParts('- No retainer: "Stop paying monthly."')).toEqual({ argument: "No retainer", words: "Stop paying monthly." });
    expect(madeParts("- No retainer")).toEqual({ argument: "No retainer", words: "" });
    expect(saysTheSame("Ships in 7 days", "Back in 7 days. No chasing.")).toBe(false);
  });
});
