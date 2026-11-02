import { describe, it, expect } from "vitest";
import { ONE_BLOT_TIER } from "../oneBlot";
import { THE_WORK } from "../../simple/theWork";

const oneBlotBlock = () => THE_WORK;
import { adBrief, ownerSaidInChat } from "../makeAds";
import { judgePrompt } from "@/lib/ads/creative/v3/judgeClaims";

describe("Blot owns the ideas and the decisions", () => {
  it("keeps stable numbers, makes every ad in one call, and reads the one [BUSINESS CONTEXT]", () => {
    const block = oneBlotBlock();
    // Dogfood 2026-11-01: numbered, and counting on across lists, so "5 and 6" always means the same two.
    expect(block).toMatch(/keep counting across the conversation/);
    expect(block).toMatch(/say in one line which ads you are making, by name/);
    // Dogfood 2026-10-27: a per-idea recipe (picture, words, why, then "first" and "riskier bet") came back
    // as the same skeleton every reply. The goal is stated, the shape is Blot's.
    expect(block).not.toMatch(/riskier bet/);
    expect(block).toMatch(/call make_ads once with every ad they chose/);
    expect(block).toMatch(/what the owner said/);
    expect(block).toMatch(/\[BUSINESS CONTEXT\] is the business in a few lines/);
    // Dogfood 2026-10-27: "make 3 ads for me" drew three blind; ideas come first unless they said what or "you pick".
    expect(block).toMatch(/is a request for your ideas first/);
  });
});

// Owner call 2026-10-30: a role, not a recipe. The per-buyer checklist came back as every angle's
// outline, so Blot is told who it is and how each angle reads, at high effort.
// Owner calls 2026-10-30 and 2026-11-01: a role and principles, never a checklist or a format.
describe("the angles come from a senior media buyer, not a checklist or a template", () => {
  it("names the role, says what an angle must do, and leaves the shape to Blot", () => {
    const block = oneBlotBlock();
    expect(block).toMatch(/the way a senior media buyer who has run Meta ads for hundreds of businesses like this one would, in your own words and your own shape/);
    expect(block).toMatch(/who the ad is for and why they would buy/);
    expect(block).toMatch(/never a catchy name for it/);
    expect(block).toMatch(/each angle.s bold line itself names what the product is, in the words \[BUSINESS CONTEXT\] uses/);
    expect(block).toMatch(/Every angle, not once for the whole list/);
    expect(block).not.toMatch(/market to …|This is the .* angle/);
    expect(block).not.toMatch(/the moment it hurts|what they tried|afraid of|who else has a say|never mentions|read_buyers/);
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
