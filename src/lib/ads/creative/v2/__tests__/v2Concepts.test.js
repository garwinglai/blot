import { describe, it, expect, afterEach } from "vitest";
import { creativeV2On, isV2 } from "../flag";
import { conceptV2Schema } from "../designSchema";
import { checkV2Concepts, checkAdCopy } from "@/lib/ads/campaignFlow/strategy/checkAdCopy";
import { renderPhaseBrief } from "@/lib/ads/campaignFlow/prompt/phaseBrief";
import { PHASES } from "@/lib/ads/campaignFlow/phase";
import { conceptsInputV2Schema } from "@/lib/ads/campaignFlow/angles/anglePickSchema";
import { renderAngleOptionsDocument } from "@/lib/ads/campaignFlow/prompt/renderAngleOptionsDocument";
import { menuConcepts } from "@/lib/ads/campaignFlow/angles/menuPicks";
import { pickBlock } from "@/lib/ads/campaignFlow/prompt/pickBlock";
import { renderConceptsBlock } from "@/lib/ads/campaignFlow/prompt/renderConceptsBlock";
import { adsFromConcepts } from "@/lib/ads/campaignFlow/strategy/adsFromConcepts";

const design = { format: "chat_demo", picture: "A founder asks why their cost per sale went up and gets a plain answer.", render: "designed", photo: null, ground: "#1F1A2E" };
const concept = (over = {}) => ({
  hook: "", idea: "Founders who live in Ads Manager.", design,
  draft: { headline: "A straight answer, not a dashboard", primary_text: "Ask Blot about your ads and get a plain answer.", description: "Free for 7 days", cta: "SIGN_UP" },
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

  it("holds numbers drawn inside the picture to the truth, and only those", () => {
    const research = { sections: { product: { price: "$79" } } };
    const inPicture = (picture) => concept({ id: "10", design: { ...design, picture } });
    const invented = (c) => checkV2Concepts([c], research).some((f) => f.includes("nothing about this business says that number"));
    expect(invented(inPicture("A card with rows: 'Watching spend', 'Suggested $20/day shift'."))).toBe(true);
    expect(invented(inPicture("A price card reading $79 a month."))).toBe(false);
  });

  it("refuses nothing on taste: sameness, grounds and openings are the brief's to steer", () => {
    const saas = { sections: { brand: { business: { name: "Blot", industry: "Technology & SaaS", description: "An AI agent that runs Meta ads for founders." } } } };
    const same = ["Blot runs your Meta ads by message", "Blot runs your Meta ads as you build", "Blot runs your Meta ads while you sleep"]
      .map((hook, i) => concept({ id: String(i + 1), hook, design: { ...design, format: "big_number", ground: "#9D7FD4" }, draft: { headline: "No retainer", primary_text: "p", description: "d" } }));
    expect(checkV2Concepts(same, saas)).toEqual([]);
  });
});

describe("v2 concepts through the flow", () => {
  const options = [{ label: "Straight answers", concepts: [concept(), concept({ hook: "Why is my CPA up?" })] }];

  it("keeps design and draft on the menu, and shows the copy and the picture under the line", () => {
    const concepts = menuConcepts(options);
    expect(concepts[0].design).toEqual(design);
    const block = pickBlock({ concepts, flat: true });
    expect(block).toContain("A straight answer, not a dashboard");
    expect(block).toContain("a chat demo: A founder asks");
    // With words on the picture, the row carries the headline and primary text beneath them.
    expect(block).toContain("A straight answer, not a dashboard · Ask Blot about your ads and get a plain answer.");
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

describe("the build keeps the concept's copy", () => {
  it("carries the drafted copy in code, so the build writes none for it", () => {
    const concepts = menuConcepts([{ label: "Straight answers", concepts: [concept(), concept({ hook: "Why is my CPA up?" })] }]);
    const record = { current: 1, versions: [{ n: 1, concepts }], chosen: concepts, chosen_at: "t", chosen_version: 1, version: 1 };
    const brief = renderPhaseBrief(PHASES.BUILD, { concepts: record });
    expect(brief).toContain("their copy is carried over as written, so they need no entry in ads");
    expect(brief).not.toContain("The copy opens where the hook leaves off");
    const { ads, fix } = adsFromConcepts({ concepts, angles: [{ label: "Straight answers" }], written: [] });
    expect(fix).toBeUndefined();
    expect(ads[0]).toMatchObject({ headline: "A straight answer, not a dashboard", description: "Free for 7 days", cta: "SIGN_UP" });
    // A line propose_strategy sent back is replaced by the entry Blot writes for it.
    const fixed = adsFromConcepts({ concepts, angles: [{ label: "Straight answers" }], written: [{ concept_id: "2", primary_text: "Shorter.", headline: "H", description: "D" }] });
    expect(fixed.ads[1].primary_text).toBe("Shorter.");
    expect(fixed.ads[0].primary_text).toBe("Ask Blot about your ads and get a plain answer.");
  });

  it("still asks for copy on an ad whose picture the owner described", () => {
    const concepts = menuConcepts([{ label: "Straight answers", concepts: [concept()] }]);
    const images = { choices: [{ concept_id: "1", source: "describe", description: "my dog" }] };
    expect(adsFromConcepts({ concepts, angles: [{ label: "Straight answers" }], images, written: [] }).fix?.[0]).toContain("Missing: 1");
  });

  it("holds a v2 set to facts only at the build", () => {
    const base = { hook: "Blot runs your Meta ads by message", headline: "Stop living in Ads Manager", primary_text: "One message instead of an afternoon of tabs.", design };
    expect(checkAdCopy([{ ...base, description: "Runs your ads by message" }], {})).toEqual([]);
    expect(checkAdCopy([{ ...base, description: "Save 40% today" }], {}).some((f) => f.includes('"40%"'))).toBe(true);
  });
});

describe("the ad-idea brief", () => {
  it("asks for what the budget runs plus two, and ends on the self-review", () => {
    const research = { intake: { daily_budget_cents: 5000 }, sections: {} };
    const brief = renderPhaseBrief(PHASES.ANGLE_PICK, { research, creativeV2: true });
    expect(brief).toMatch(/write the \d+ strongest as finished ads/);
    expect(brief.trim().endsWith("Fix what you find, then call.")).toBe(true);
  });
});

describe("typed angles and the menu message", () => {
  it("writes typed angles' ads whole, with the v2 guidance", () => {
    expect(conceptsInputV2Schema.safeParse({ heard: null, change_summary: null, concepts: [{ angle: "Their own", ...concept() }] }).success).toBe(true);
    const anglePick = { current: 1, versions: [{ n: 1, options: [{ label: "Their own", argument: "a" }] }], chosen: [{ label: "Their own", argument: "a", from_owner: true }], chosen_at: "t" };
    const brief = renderPhaseBrief(PHASES.CONCEPTS, { anglePick, creativeV2: true });
    expect(brief).toContain("ONE IDEA PER AD");
    expect(brief).toContain("Fix what you find, then call.");
  });

  it("says the buyer back above the picker, without machine dashes", () => {
    const concepts = menuConcepts([{ label: "Straight answers", concepts: [concept()] }]);
    const anglePick = { current: 1, versions: [{ n: 1, at: "2026-09-30T00:00:00Z", buyer_read: "Busy founder \u2014 no time; wants answers.", options: [{ label: "Straight answers" }] }] };
    const doc = renderAngleOptionsDocument({ anglePick, concepts: { current: 1, versions: [{ n: 1, at: "2026-09-30T00:00:01Z", concepts }] } });
    expect(doc).toContain("Who I wrote these for:\n\n> Busy founder, no time, wants answers.");
  });
});

describe("a v2 box settles", () => {
  it("is complete with its agreed copy and the objective's CTA, so generation stops", async () => {
    const { deriveStatus } = await import("@/lib/ads/cohortDraft/cohortDraftShape");
    const { copyForBox } = await import("@/lib/ai/agents/blot/creativePhase/generation/buildCreativeContext");
    const { objectiveCta } = await import("@/lib/ads/creative/objectiveCta");
    const box = { angle: { label: "Straight answers", design }, agreed_copy: { primary_text: "Ask Blot.", headline: "Plain answers", description: "Free for 7 days" } };
    const generated = { cta: objectiveCta("SALES") };
    const bound = { ...box, asset_id: "a1", cta: generated.cta, copy: copyForBox(generated, box) };
    expect(bound.copy.primary_texts[0].text).toBe("Ask Blot.");
    expect(deriveStatus(bound)).toBe("complete");
    expect(deriveStatus({ ...bound, cta: null })).not.toBe("complete");
  });
});
