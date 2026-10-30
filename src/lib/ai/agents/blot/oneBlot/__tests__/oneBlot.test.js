import { describe, it, expect } from "vitest";
import { oneBlotBlock, ONE_BLOT_TIER } from "../oneBlot";
import { withOneBlot } from "../oneBlotTools";
import { adBrief, ownerSaidInChat } from "../makeAds";
import { judgePrompt } from "@/lib/ads/creative/v3/judgeClaims";

describe("Blot owns the ideas and the decisions", () => {
  it("keeps stable numbers, makes every ad in one call, and reads the one [BUSINESS CONTEXT]", () => {
    const block = oneBlotBlock();
    // Dogfood 2026-10-27: numbers across several lists were misread, so angles are bullets picked by name.
    expect(block).toMatch(/List them as bullets, never numbers, each opening with a short bold name/);
    expect(block).toMatch(/say in one line which ads you are making, by name/);
    // Dogfood 2026-10-27: a per-idea recipe (picture, words, why, then "first" and "riskier bet") came back
    // as the same skeleton every reply. The goal is stated, the shape is Blot's.
    expect(block).toMatch(/who the person is, what they are dealing with or want, and why this business is the answer/);
    expect(block).not.toMatch(/riskier bet/);
    expect(block).toMatch(/call make_ads ONCE with every ad they chose/);
    expect(block).toMatch(/what the owner said in this chat/);
    expect(block).toMatch(/\[THE CLIENT\] in \[BUSINESS CONTEXT\]/);
    // Dogfood 2026-10-27: "make 3 ads for me" drew three blind; ideas come first unless they said what or "you pick".
    expect(block).toMatch(/is a request for your ideas first/);
  });

  // The main path since 2026-10-30: no switch, every plain chat with no campaign in play (runBlot).
  it("swaps the ideas tool and the ad tool for make_ads in plain chat", () => {
    const images = { propose_ad_ideas: 1, generate_ad: 2, edit_image: 3 };
    expect(withOneBlot(images, {})).toBe(images);
    const swapped = withOneBlot(images, { oneBlot: true });
    expect(Object.keys(swapped).sort()).toEqual(["edit_image", "make_ads"]);
  });
});

// Eval 2026-10-28: thinking the buyers through in the one call tied a separate read_buyers call on
// grade and spoke first in 10s, not 29s, so that call is gone.
describe("the buyers are thought through in the one call", () => {
  it("thinks the buyers through first, before ideas and before it picks, at high effort", () => {
    const block = oneBlotBlock();
    expect(block).toMatch(/In your thinking, work out the different people who buy this/);
    expect(block).toMatch(/never where one comes from/);
    expect(block).toMatch(/at least two angles are buyers or moments \[THE CLIENT\] never mentions/);
    expect(block).toMatch(/When you pick, think the buyers through first too/);
    expect(block).not.toMatch(/read_buyers/);
    expect(ONE_BLOT_TIER).toBe("high");
  });
});

describe("make_ads", () => {
  it("hands the writer the angle, and words or picture notes only when they were settled", () => {
    expect(adBrief({ angle: "Founders turned away by agencies" })).toBe("The ad argues this angle: Founders turned away by agencies");
    const settled = adBrief({ angle: "Halloween rush", words: "Halloween ads in 1 day.", picture: "a lightbox with a pumpkin" });
    expect(settled).toMatch(/Agreed about the picture: a lightbox with a pumpkin/);
    expect(settled).toMatch(/The words on the image are exactly: "Halloween ads in 1 day\."/);
  });
  it("hands the truth check what the owner typed, including this message", () => {
    const said = ownerSaidInChat([{ role: "user", content: "make 3 ads" }, { role: "assistant", content: "ideas" }], "Turn around in 1 day.");
    expect(said).toMatch(/make 3 ads/);
    expect(said).toMatch(/Turn around in 1 day/);
    expect(said).not.toMatch(/ideas/);
  });
});

describe("the truth check reads what the owner said (dogfood 2026-10-26)", () => {
  const research = { sections: { brand: { business: { name: "Northgate" } }, facts: { count: 1, detail: ["Delivered in 7 days"] } } };
  it("tells the judge the owner's own claims are theirs", () => {
    const prompt = judgePrompt({ ads: [{ on_image: "Halloween ads back in 1 day." }], research, ownerSaid: "Turn around in 1 day." });
    expect(prompt).toMatch(/A claim they made here is theirs to make/);
    expect(prompt).toMatch(/Turn around in 1 day\./);
  });
  it("says nothing about the owner when there is nothing they said", () => {
    expect(judgePrompt({ ads: [{ on_image: "x" }], research })).not.toMatch(/WHAT THE OWNER SAID/);
  });
});
