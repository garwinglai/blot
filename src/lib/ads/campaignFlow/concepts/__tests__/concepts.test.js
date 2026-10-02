/**
 * The concepts step: one idea per ad, numbered in code so "1a" means the same thing to the
 * owner, the tab and the build.
 */
import { describe, it, expect, vi } from "vitest";

// The ads come from writeAdIdeas on v2; here the ones handed in stand for what it wrote.
vi.mock("@/lib/ai/agents/blot/simple/writeAdsForTool", () => ({
  writeAdsForTool: async (_ctx, { request }) => request,
  WRITE_AGAIN: "Call the tool again and a fresh set is written.",
}));
import {
  numberConcepts, idsOnlyReply, blotConceptPicks, conceptsSettled, chosenConcepts, saidBlotPicksConcepts, BLOT_PICKS_CONCEPTS_TEXT,
} from "../conceptsRecord";
import { renderConceptsDocument } from "../../prompt/renderConceptsDocument";
import { checkHooks } from "../../strategy/checkAdCopy";

const raw = (angle, hook) => ({ angle, hook, idea: "An idea." });

describe("numbering", () => {
  it("numbers by the chosen angles' order, not the order written", () => {
    const { concepts } = numberConcepts([raw("Two", "b"), raw("One", "a"), raw("two", "c")], ["One", "Two"]);
    // Plain numbers in reading order (owner call 2026-09-29), angles first.
    expect(concepts.map((c) => c.id)).toEqual(["1", "2", "3"]);
    expect(concepts.map((c) => c.angle_index)).toEqual([0, 1, 1]);
  });

  it("names an angle nobody chose instead of numbering it", () => {
    expect(numberConcepts([raw("One", "a"), raw("Invented", "b")], ["One"])).toEqual({ unknown: ["Invented"] });
  });
});

describe("a reply that is only a pick", () => {
  const concepts = [{ id: "1a" }, { id: "1b" }, { id: "2a" }];

  it("reads ids, however they are joined", () => {
    expect(idsOnlyReply("1a and 2a", concepts)).toEqual(["1a", "2a"]);
    expect(idsOnlyReply("1b, 2a.", concepts)).toEqual(["1b", "2a"]);
    expect(idsOnlyReply("Let's go 1a", concepts)).toEqual(["1a"]);
  });

  // Anything more is a sentence, and a sentence goes to the model.
  it("leaves a sentence, or an id that was never put up, to the model", () => {
    expect(idsOnlyReply("1a but funnier", concepts)).toBe(null);
    expect(idsOnlyReply("1a and 3c", concepts)).toBe(null);
    expect(idsOnlyReply("what is 1a?", concepts)).toBe(null);
  });
});

describe("the hand-it-back tab", () => {
  it("is matched exactly", () => {
    expect(saidBlotPicksConcepts(BLOT_PICKS_CONCEPTS_TEXT)).toBe(true);
    expect(saidBlotPicksConcepts("can blot pick one of these")).toBe(false);
  });

  // Every chosen angle is tested before any gets a second ad.
  it("takes the strongest of each angle first, in turn", () => {
    const c = (id, i) => ({ id, angle_index: i });
    const picks = blotConceptPicks([c("1a", 0), c("1b", 0), c("1c", 0), c("2a", 1), c("2b", 1)], 3);
    expect(picks.map((p) => p.id)).toEqual(["1a", "2a", "1b"]);
  });
});

describe("the record", () => {
  const record = { current: 2, versions: [{ n: 1 }, { n: 2 }], chosen_at: "t", chosen_version: 1, chosen: [{ id: "1a" }] };

  // A new set reopens the choice, same rule as the angle menu.
  it("is settled only by a pick from the current set", () => {
    expect(conceptsSettled(record)).toBe(false);
    expect(chosenConcepts(record)).toEqual([]);
    expect(conceptsSettled({ ...record, chosen_version: 2 })).toBe(true);
  });
});

describe("the message the owner reads", () => {
  const concepts = [
    { id: "1a", angle: "Money out", hook: "You paid for clicks.", idea: "a receipt", angle_index: 0 },
    { id: "2a", angle: "Agency bill", hook: "Your retainer ate the budget.", idea: "an invoice", angle_index: 1 },
  ];
  const record = { versions: [{ n: 1, concepts, heard: "Testing money out and the agency bill." }], current: 1 };
  const research = { intake: { daily_budget_cents: 5000 }, sections: {} };

  /**
   * ⚠️ A CHECKLIST, NOT A LIST TO TYPE BACK. Owner call 2026-09-28: the ids were read off the
   * message and typed into chat. The block is what the composer turns into a picker, with
   * Blot's picks already checked, so the common answer is one tap.
   */
  it("opens on what they picked, then hands the composer the concepts grouped by angle", () => {
    const doc = renderConceptsDocument({ concepts: record, research });
    expect(doc.indexOf("Testing money out")).toBe(0);
    const pick = JSON.parse(doc.match(/```blot-pick\n(.*)\n```/)[1]);
    expect(pick.groups).toEqual([
      { label: "Money out", items: [{ id: "1a", text: "You paid for clicks." }] },
      { label: "Agency bill", items: [{ id: "2a", text: "Your retainer ate the budget." }] },
    ]);
    expect(pick.picked).toEqual(["1a", "2a"]);
    expect(pick.verb).toBe("Run");
    // The hook only: the idea read as a picture description, which is the next step's question.
    expect(doc).not.toContain("a receipt");
    expect(doc).not.toMatch(/[—;]/);
  });

  // What the picker sends is a reply the server records without a model.
  it("reads the picker's own reply as a pick", () => {
    expect(idsOnlyReply("Run 1a and 2a", concepts)).toEqual(["1a", "2a"]);
    expect(idsOnlyReply("Run 1a, 2a", concepts)).toEqual(["1a", "2a"]);
  });

  it("says nothing when no concepts are on record", () => {
    expect(renderConceptsDocument({ concepts: null })).toBe("");
  });
});

describe("the hooks", () => {
  const research = { sections: { brand: { voice: { words_to_avoid: ["guesswork"] } }, product: { title: "Blot" } } };
  const hook = (h, angle = "Money out") => ({ id: "1a", angle, hook: h });

  it("names each problem by concept id", () => {
    expect(checkHooks([hook("No more guesswork.")], research)[0]).toContain("1a uses \"guesswork\"");
    expect(checkHooks([hook("Money out")], research)[0]).toContain("1a's hook is its angle word for word");
    expect(checkHooks([hook("Save $3,000 a month")], research)[0]).toContain("1a puts \"$3,000\"");
    expect(checkHooks([hook("x".repeat(95))], research)[0]).toContain("cannot be read at a glance");
  });

  it("passes a hook that holds up", () => {
    expect(checkHooks([hook("You paid for clicks that never bought.")], research)).toEqual([]);
  });
});

/**
 * ⚠️ A SAVE THAT DID NOT LAND IS NOT A SAVE. Live 2026-09-28 (71f947e3): the angle menu's
 * write failed, the tool said recorded anyway, and the owner was told "here are six angles"
 * over a menu that did not exist, so their tap next turn had nothing to pick from.
 */
describe("a write that fails", () => {
  it("is reported to Blot as not recorded, so it tries again", async () => {
    const { createProposeConceptsTool } = await import("@/lib/ai/agents/blot/simple/proposeConcepts");
    const option = (label) => ({ label, argument: "a", buyer_reason: "b", angle_strategy: "pain", awareness: "problem_aware" });
    const metadata = { campaign_angle_pick: { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, options: [option("One")] }], chosen_at: "t", chosen_version: 1, chosen: [option("One")] } };
    const chain = {
      select: () => chain, eq: () => chain,
      maybeSingle: async () => ({ data: { metadata }, error: null }),
      update: () => ({ eq: () => ({ eq: async () => ({ error: { message: "boom" } }) }) }),
    };
    const ctx = { supabase: { from: () => chain }, userId: "u1", conversationId: "c1", conversation: { metadata }, mentionScope: { activeProductId: "p1" }, history: [] };
    const out = JSON.parse(await createProposeConceptsTool(ctx).execute({
      heard: null, change_summary: null,
      ads: ["You paid for clicks.", "Nobody bought."].map((hook) => ({
        who: "w", feel: "f", awareness: "problem_aware", argument: "One", why: "y", format: "chat demo", why_it_stops: "s",
        picture: "A chat.", on_image_words: hook, render: "designed", photo: null, headline: "H", primary_text: "P", description: "D",
        cta: "SIGN_UP", kind: "chat_demo", hook_type: "callout", offer: "none",
      })),
    }));
    expect(out.recorded).toBe(false);
    expect(out.fix_these[0]).toContain("did not save (write_failed)");
  });
});
