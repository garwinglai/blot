import { describe, it, expect, afterEach } from "vitest";
import { creativeV2On, isV2 } from "../flag";
import { conceptV2Schema } from "../designSchema";
import { checkV2Concepts, missingOutput, checkAdCopy } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { pickBlock } from "@/lib/ads/campaignFlow/prompt/pickBlock";
import { renderConceptsBlock } from "@/lib/ads/campaignFlow/prompt/renderConceptsBlock";
import { adsFromConcepts } from "@/lib/ads/campaignFlow/strategy/adsFromConcepts";

const design = { format: "chat_demo", picture: "A founder asks why their cost per sale went up and gets a plain answer.", render: "designed", photo: null, ground: "#1F1A2E" };
const concept = (over = {}) => ({
  hook: "", idea: "Founders who live in Ads Manager.", design,
  draft: { headline: "A straight answer, not a dashboard", primary_text: "Ask Blot about your ads and get a plain answer." },
  tags: { speaks_to: "solo founder", picture: "chat_demo", hook_type: "question", offer: "none" },
  ...over,
});

describe("creative v2 flag", () => {
  const before = process.env.CREATIVE_V2;
  afterEach(() => { process.env.CREATIVE_V2 = before; });

  it("is on for everyone, and off only when switched off", () => {
    delete process.env.CREATIVE_V2;
    expect(creativeV2On("u1")).toBe(true);
    process.env.CREATIVE_V2 = "off";
    expect(creativeV2On("u1")).toBe(false);
  });

  it("marks a concept v2 only when it carries a picture", () => {
    expect(isV2(concept())).toBe(true);
    expect(isV2({ hook: "x" })).toBe(false);
  });
});

describe("v2 concept", () => {
  it("parses a whole ad, words on the picture allowed to be empty", () => {
    expect(conceptV2Schema.safeParse({ angle: "Straight answers", ...concept() }).success).toBe(true);
  });

  it("holds the picture to eight words and the drafts to the truth checks", () => {
    const research = { sections: { product: { price: "$79" }, brand: { voice: { words_to_avoid: ["guesswork"] } } } };
    const faults = checkV2Concepts([
      concept({ id: "1", angle: "A", hook: "one two three four five six seven eight nine" }),
      concept({ id: "2", angle: "B", draft: { headline: "No guesswork", primary_text: "Agencies charge $4,000. Not us." } }),
    ], research);
    expect(faults.some((f) => f.startsWith("1 puts 9 words"))).toBe(true);
    expect(faults.some((f) => f.includes("guesswork"))).toBe(true);
    expect(faults.some((f) => f.includes('"$4,000"'))).toBe(true);
  });

  it("asks software ads that show no demo to say what they are", () => {
    const research = { sections: { brand: { business: { name: "Blot", industry: "Technology & SaaS", description: "An AI agent that runs Meta ads for founders." } } } };
    const big = (hook, headline) => concept({ id: "9", hook, design: { ...design, format: "big_number" }, draft: { headline, primary_text: "p" } });
    const unsaid = (c) => checkV2Concepts([c], research).some((f) => f.includes("never says what it is"));
    expect(unsaid(big("$79 a month.", "No retainer"))).toBe(true);
    expect(unsaid(big("$79 a month.", "Your Meta ads, run by AI"))).toBe(false);
    expect(unsaid(concept({ id: "8" }))).toBe(false); // a chat demo shows it
    const shoes = { sections: { brand: { business: { name: "Allbirds", industry: "Fashion & Apparel", description: "Shoes." } } } };
    expect(checkV2Concepts([big("Feels like nothing", "Light")], shoes).some((f) => f.includes("never says what it is"))).toBe(false);
  });

  it("sends back a set that all sits on one ground, and passes a varied one", () => {
    const on = (ground) => concept({ design: { ...design, ground } });
    expect(checkV2Concepts([on("#9D7FD4"), on("#9d7fd4"), on("#9D7FD4")], {}).some((f) => f.startsWith("Every ad sits on"))).toBe(true);
    expect(checkV2Concepts([on("#9D7FD4"), on("#1F1A2E"), on("#FFFFFF")], {}).some((f) => f.startsWith("Every ad sits on"))).toBe(false);
  });
});

describe("v2 concepts through the flow", () => {
  const options = [{ label: "Straight answers", concepts: [concept(), concept({ hook: "Why is my CPA up?" })] }];

  it("keeps design and draft on the menu, and shows the picture under the line", () => {
    const concepts = menuConcepts(options);
    expect(concepts[0].design).toEqual(design);
    const block = pickBlock({ concepts, flat: true });
    expect(block).toContain("A straight answer, not a dashboard");
    expect(block).toContain("a chat demo: A founder asks");
  });

  it("hands the build the drafted copy and never a headline for a wordless picture", () => {
    const concepts = menuConcepts(options);
    const text = renderConceptsBlock({ concepts: { current: 1, versions: [{ n: 1, concepts }], chosen: concepts, chosen_at: "t", chosen_version: 1, version: 1 } });
    expect(text).toContain("drafted headline: \"A straight answer, not a dashboard\"");
    expect(text).toContain("words on it: none");
    const { ads } = adsFromConcepts({
      concepts,
      angles: [{ label: "Straight answers" }],
      written: concepts.map((c) => ({ concept_id: c.id, primary_text: "p", headline: "Headline", description: "d" })),
    });
    expect(ads[0].hook).toBe("");
    expect(ads[0].design).toEqual(design);
    expect(ads[1].hook).toBe("Why is my CPA up?");
  });
});

describe("the 2026-09-30 dogfood fixes", () => {
  const saas = { sections: { brand: { business: { name: "Blot", industry: "Technology & SaaS", description: "An AI agent that runs Meta ads for founders." } } } };
  const ad = (id, hook, over = {}) => concept({ id, hook, design: { ...design, format: "statement" }, draft: { headline: "h", primary_text: "p" }, ...over });

  it("counts words drawn inside the picture as saying what the software is", () => {
    const inPicture = ad("1", "Your Friday, back.", { design: { ...design, format: "chart", picture: "A card headed 'AI agent running your Meta ads' with four rows." } });
    expect(checkV2Concepts([inPicture], saas).some((f) => f.includes("never says what it is"))).toBe(false);
  });

  it("sends back a menu whose image lines open the same way", () => {
    const set = ["Blot runs your Meta ads by message", "Blot runs your Meta ads as you build", "Blot runs your Meta ads while you sleep"].map((h, i) => ad(String(i + 1), h));
    expect(checkV2Concepts(set, saas).some((f) => f.includes('open their image line with "blot runs your"'))).toBe(true);
    expect(checkV2Concepts(set.slice(0, 2), saas).some((f) => f.includes("open their image line"))).toBe(false);
  });

  it("asks for an output ad when the product makes something, and not otherwise", () => {
    const demo = [ad("1", "x")];
    expect(missingOutput("ad images", demo)).toHaveLength(1);
    expect(missingOutput("ad images", [ad("1", "x", { design: { ...design, format: "output" } })])).toEqual([]);
    expect(missingOutput(null, demo)).toEqual([]);
  });

  it("sends back a description that repeats the picture's words", () => {
    const base = { hook: "Blot runs your Meta ads by message", headline: "Stop living in Ads Manager", primary_text: "One message instead of an afternoon of tabs. Blot runs your Meta ads.", design };
    const repeat = checkAdCopy([{ ...base, description: "Runs your ads by message" }], {});
    expect(repeat.some((f) => f.includes("repeats the words on its picture"))).toBe(true);
    const fresh = checkAdCopy([{ ...base, description: "Free for 7 days" }], {});
    expect(fresh.some((f) => f.includes("repeats the words on its picture"))).toBe(false);
  });
});
