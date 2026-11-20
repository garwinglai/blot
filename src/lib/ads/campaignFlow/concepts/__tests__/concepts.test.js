/**
 * The ads for the chosen angles, numbered in code so "2" means the same ad to the owner and the
 * build, and the tool that writes and records them (choose_campaign_angles, owner call 2026-10-28).
 */
import { describe, it, expect, vi } from "vitest";

// The ads come from writeAdIdeas; here they stand for what it wrote.
const written = vi.hoisted(() => ({ ads: [] }));
vi.mock("@/lib/ai/agents/blot/simple/writeAdsForTool", () => ({
  writeAdsForTool: async () => ({ ads: written.ads, leftover: [] }),
  withNotes: (result) => result,
}));
// The described-ad writer, standing for what it wrote from the owner's picture.
const describedCalls = vi.hoisted(() => []);
vi.mock("@/lib/ads/creative/v3/describedAd", () => ({
  describedPicture: async (args) => {
    describedCalls.push(args);
    return { hook: "AI that runs your meta ads", image_prompt: `THEIR AD: ${args.description}`, picture: "Their split screen." };
  },
}));
import { numberConcepts, conceptsSettled, chosenConcepts } from "../conceptsRecord";
import { checkHooks } from "../../strategy/checkAdCopy";
import { createChooseCampaignAnglesTool, onePerAngle } from "@/lib/ai/agents/blot/simple/chooseCampaignAngles";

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

describe("the record", () => {
  const record = { current: 2, versions: [{ n: 1 }, { n: 2 }], chosen_at: "t", chosen_version: 1, chosen: [{ id: "1a" }] };

  // A new set reopens the choice, same rule as the angle menu.
  it("is settled only by a pick from the current set", () => {
    expect(conceptsSettled(record)).toBe(false);
    expect(chosenConcepts(record)).toEqual([]);
    expect(conceptsSettled({ ...record, chosen_version: 2 })).toBe(true);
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

/** A conversation row the tool reads fresh before every write, as mergeConversationKey does. */
function store({ fail = false } = {}) {
  const row = { metadata: { campaign_research: { version: 1, product_id: "p1", sections: {} } } };
  const chain = {
    select: () => chain, eq: () => chain,
    maybeSingle: async () => ({ data: { metadata: row.metadata }, error: null }),
    update: (patch) => ({ eq: () => ({ eq: async () => { if (fail) return { error: { message: "boom" } }; row.metadata = patch.metadata; return { error: null }; } }) }),
  };
  return { row, supabase: { from: () => chain } };
}
const ad = (argument, hook) => ({
  who: "w", feel: "f", awareness: "problem_aware", argument, why: "y", format: "chat demo", why_it_stops: "s",
  picture: "A chat on a phone.", on_image_words: hook, render: "designed", photo: null, headline: "H", primary_text: "P", description: "D",
  cta: "SIGN_UP", kind: "chat_demo", hook_type: "callout", offer: "none",
});
const ctxFor = (db) => ({ supabase: db.supabase, userId: "u1", conversationId: "c1", conversation: { metadata: db.row.metadata }, mentionScope: { activeProductId: "p1" }, history: [] });

describe("choose_campaign_angles", () => {
  it("asks which to drop, and records nothing, when they chose more than the budget runs", async () => {
    const db = store();
    const out = JSON.parse(await createChooseCampaignAnglesTool(ctxFor(db)).execute({
      angles: ["One", "Two", "Three"].map((name) => ({ name, angle: `${name}, argued` })), blot_picked: false,
    }));
    expect(out).toMatchObject({ recorded: false, too_many: true, budget_runs: 2 });
    expect(db.row.metadata.campaign_angle_pick).toBeUndefined();
  });

  it("writes one ad per angle, settles the angles and the ads, and puts up the pictures question", async () => {
    const db = store();
    const ctx = ctxFor(db);
    written.ads = [ad("Agency bill", "You paid for a report."), ad("Agency bill", "A second take."), ad("Too small", "They turned you away.")];
    const out = JSON.parse(await createChooseCampaignAnglesTool(ctx).execute({
      angles: [{ name: "Agency bill", angle: "Founders paying a retainer", words: "No retainer." }, { name: "Too small", angle: "Turned away by agencies" }], blot_picked: false,
    }));
    // The angles as described, so a set Blot picked is said as who it targets (dogfood 2026-10-31).
    expect(out).toMatchObject({ recorded: true, ads: [{ name: "Agency bill", angle: "Founders paying a retainer" }, { name: "Too small", angle: "Turned away by agencies" }] });
    const m = db.row.metadata;
    expect(m.campaign_angle_pick.chosen.map((o) => o.label)).toEqual(["Agency bill", "Too small"]);
    expect(m.campaign_angle_pick.chosen[0].words).toBe("No retainer.");
    expect(chosenConcepts(m.campaign_concepts).map((c) => [c.id, c.angle])).toEqual([["1", "Agency bill"], ["2", "Too small"]]);
    expect(m.campaign_images.concept_ids).toEqual(["1", "2"]);
    expect(ctx.stepDocument).toMatch(/Discuss the images together/);
    expect(ctx.stepDocument).toMatch(/Have Blot generate/);
  });

  /**
   * ⚠️ A SAVE THAT DID NOT LAND IS NOT A SAVE. Live 2026-09-28 (71f947e3): a write failed, the
   * tool said recorded anyway, and the owner was told about ads that did not exist.
   */
  it("is reported to Blot as not recorded when the write fails", async () => {
    written.ads = [ad("One", "A line.")];
    const out = JSON.parse(await createChooseCampaignAnglesTool(ctxFor(store({ fail: true }))).execute({ angles: [{ name: "One", angle: "o" }], blot_picked: true }));
    expect(out.recorded).toBe(false);
  });

  /**
   * ⚠️ A PICTURE THEY DESCRIBED IS THEIR AD (campaign 5acaa445, 2026-11-20): the chat carried its own
   * paraphrase as the picture, and made one up where they described none, and the set's writer drew both.
   */
  it("writes a picture they described as their ad, and leaves an invented one to Blot", async () => {
    const db = store();
    const said = `Ad 1 is AI to run meta ads. Image should be split screen. Left side says "AI that runs your meta ads" Underneath that show 2 buttons approve and deny. On the right side, show an ad image for running shoes of your choice.
Ad 2 target last minute black friday businesses. Mention black friday is coming, let ai manage your ads while you manage orders.`;
    const ctx = { ...ctxFor(db), userMessage: said };
    describedCalls.length = 0;
    written.ads = [ad("Split Screen", "Blot's line."), ad("Black Friday Rush", "Blot's other line.")];
    const theirs = `Image should be split screen. Left side says "AI that runs your meta ads" Underneath that show 2 buttons approve and deny. On the right side, show an ad image for running shoes of your choice.`;
    const out = JSON.parse(await createChooseCampaignAnglesTool(ctx).execute({
      angles: [
        { name: "Split Screen", angle: "AI that runs your Meta ads", picture: theirs, their_own: true },
        { name: "Black Friday Rush", angle: "Black Friday sellers", picture: "Black Friday urgency theme, a busy store owner handling orders while the ads run themselves.", their_own: true },
      ],
      blot_picked: false,
    }));
    expect(out.recorded).toBe(true);
    expect(describedCalls.map((c) => c.description)).toEqual([theirs]);
    const [one, two] = chosenConcepts(db.row.metadata.campaign_concepts);
    expect(one.design).toMatchObject({ owner_described: true, image_prompt: `THEIR AD: ${theirs}` });
    expect(one.hook).toBe("AI that runs your meta ads");
    // The copy the set's writer wrote stays with their picture.
    expect(one.draft.headline).toBe("H");
    expect(two.design.owner_described).toBeUndefined();
    expect(db.row.metadata.campaign_angle_pick.chosen[1].picture).toBeNull();
  });

  it("keeps the first ad per angle when the writer wrote two", () => {
    const kept = onePerAngle([{ id: "1", angle_index: 0 }, { id: "2", angle_index: 0 }, { id: "3", angle_index: 1 }]);
    expect(kept).toEqual([{ id: "1", angle_index: 0 }, { id: "2", angle_index: 1 }]);
  });
});
