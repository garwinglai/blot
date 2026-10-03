import { describe, it, expect } from "vitest";
import { checkV2Concepts } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { ideasToOptions } from "../ideasToMenu";

// An image asked for outside a campaign carries no copy (owner call 2026-10-02). The copy checks
// must not send it back for copy it was told not to write.
const idea = { who: "solo founder", feel: "stretched", awareness: "problem_aware", argument: "Straight answers", why: "They want a call.", format: "chat demo", why_it_stops: "It answers them.", picture: "A founder reads a plain answer on a phone.", on_image_words: "Ask. Get a straight answer.", render: "designed", photo: null, kind: "chat_demo", hook_type: "question", offer: "none" };

describe("an image-only idea", () => {
  it("is not faulted for copy it has none of", () => {
    const faults = checkV2Concepts(menuConcepts(ideasToOptions([idea])), { sections: { product: { title: "Blot" } } });
    expect(faults.filter((f) => /headline|primary text|description/i.test(f))).toEqual([]);
  });
});
