/**
 * The images step: where each chosen concept's picture comes from, per ad, in any mix.
 */
import { describe, it, expect } from "vitest";
import { imagesAsked, imagesSettled, saidGenerateAll, GENERATE_ALL_TEXT, DISCUSS_IMAGES_TEXT } from "../imagesRecord";
import { verifyImageChoices, byListNumber, extractImageChoices } from "../extractImageChoices";
import { renderImagesDocument } from "../../prompt/renderImagesDocument";
import { composeStepDocument, stepSnapshot } from "../../prompt/composeStepDocument";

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

describe("which ad an answer is for", () => {
  // Dogfood 2026-10-02: ids "2" and "o1" listed as 1 and 2, and "for 2" went to id 2.
  const menu = [{ id: "2", hook: "1 photo in. 20 ads out." }, { id: "o1", hook: "Chat with it like your media buyer" }];

  it("maps the number the owner saw to its ad, never to an id that looks like it", () => {
    const out = byListNumber({ answered: true, choices: [{ ad: 2, source: "describe", description: "a split screen" }] }, menu);
    expect(out.choices[0].concept_id).toBe("o1");
    expect(byListNumber({ choices: [{ ad: 3, source: "generate" }] }, menu).choices[0].concept_id).toBe(null);
  });

  it("shows the reader only list numbers", async () => {
    let seen = "";
    const generate = async (_t, { prompt }) => { seen = prompt; return { object: { answered: true, choices: [{ ad: 2, source: "generate" }], rest_generate: false } }; };
    const out = await extractImageChoices({ transcript: [{ role: "user", content: "generate 2" }], concepts: menu, generate });
    expect(seen).toContain("- Ad 1: 1 photo in. 20 ads out.");
    expect(seen).not.toMatch(/\bo1\b/);
    expect(out).toEqual([{ concept_id: "o1", source: "generate" }]);
  });
});

describe("what survives the read", () => {
  const shared = [{ asset_id: "a1", kind: "finished_ad" }, { asset_id: "v1", kind: "video_ad" }];
  const transcript = [{ role: "user", content: "use my ad for 1a and for 2a a founder asleep at the desk" }];
  const read = (choices, extra = {}) => verifyImageChoices({ answered: true, choices, rest_generate: false, ...extra }, { concepts, shared, transcript });

  it("keeps a picture they really shared and a description in their own words", () => {
    expect(read([
      { concept_id: "1a", source: "own_ad", asset_id: "a1" },
      { concept_id: "2a", source: "describe", description: "a founder asleep at the desk" },
    ])).toEqual([
      { concept_id: "1a", source: "own_ad", asset_id: "a1" },
      { concept_id: "2a", source: "describe", description: "a founder asleep at the desk" },
    ]);
  });

  // A description they never gave would be honored literally at render, as theirs.
  it("drops a picture never shared, a description they never gave, and a concept that does not exist", () => {
    expect(read([
      { concept_id: "1a", source: "own_ad", asset_id: "nope" },
      { concept_id: "2a", source: "describe", description: "a sunset over the ocean" },
      { concept_id: "9z", source: "generate" },
    ])).toBe(null);
  });

  // No image model recreates a clip, so a video only ever runs as it is.
  it("runs a video as it is, whatever it was asked to be", () => {
    expect(read([{ concept_id: "1a", source: "reference", asset_id: "v1", use: "remake_for_product" }]))
      .toEqual([{ concept_id: "1a", source: "own_ad", asset_id: "v1" }]);
  });

  // Owner call 2026-10-28: the pictures can be talked through, so a picture Blot suggested and the
  // owner agreed to is theirs. Only one Blot really showed them, and only a change in their words.
  it("keeps a picture Blot suggested that they agreed to, with their change", () => {
    const talk = [
      { role: "assistant", content: "1. A torn invoice on a desk, with \"No retainer\" set large. 2. A phone with three ads." },
      { role: "user", content: "love 1, but make it at night" },
    ];
    const agreed = (c) => verifyImageChoices({ answered: true, choices: [{ concept_id: "1a", source: "describe", ...c }], rest_generate: false }, { concepts, shared, transcript: talk });
    expect(agreed({ agreed_suggestion: "A torn invoice on a desk", change: "make it at night" }))
      .toEqual([{ concept_id: "1a", source: "describe", description: "The owner's change, which wins over anything below it: make it at night\nThe picture it changes: A torn invoice on a desk" }]);
    expect(agreed({ agreed_suggestion: "A torn invoice on a desk", change: "make it purple" }))
      .toEqual([{ concept_id: "1a", source: "describe", description: "A torn invoice on a desk" }]);
    expect(agreed({ agreed_suggestion: "A smiling founder on a beach" })).toBe(null);
  });

  // Dogfood 2026-10-28: "can you come up with a different picture for ad 2?" was settled as Blot makes it.
  it("keeps an ad they asked to rethink open, even when the rest are generated", () => {
    const out = verifyImageChoices(byListNumber({ answered: true, choices: [{ ad: 1, source: "own_ad", asset_id: "a1" }], rest_generate: true, rethink: [2] }, concepts), { concepts, shared, transcript });
    expect(out).toEqual([{ concept_id: "1a", source: "own_ad", asset_id: "a1" }, { concept_id: "2a", rethink: true }]);
  });

  it("fills the rest with generate when they said so, and reads nothing when they did not answer", () => {
    expect(read([{ concept_id: "1a", source: "own_ad", asset_id: "a1" }], { rest_generate: true }))
      .toEqual([{ concept_id: "1a", source: "own_ad", asset_id: "a1" }, { concept_id: "2a", source: "generate" }]);
    expect(verifyImageChoices({ answered: false, choices: [], rest_generate: false }, { concepts })).toBe(null);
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

/** In-memory conversations row, as mergeConversationKey reads and writes it. */
function fakeSupabase(metadata) {
  const row = { metadata };
  const chain = {
    select: () => chain, eq: () => chain,
    maybeSingle: async () => ({ data: { metadata: row.metadata }, error: null }),
    update: (patch) => { row.metadata = patch.metadata; return { eq: () => ({ eq: async () => ({ error: null }) }) }; },
  };
  return { from: () => chain, row };
}

/**
 * ⚠️ ONLY WHAT MOVED THIS TURN, AND THE LATEST STEP WINS. A menu reprinted on every reply is
 * a step that cannot be talked to; a pick recorded this turn shows the next question.
 */
describe("which message a turn sends", () => {
  const c = (id, i) => ({ id, angle: i ? "Two" : "One", hook: `hook ${id}`, idea: "i", angle_index: i });
  const up = { version: 1, product_id: "p1", current: 1, versions: [{ n: 1, concepts: [c("1a", 0), c("2a", 1)] }], chosen_at: null, chosen_version: null, chosen: [] };
  const chosen = { ...up, chosen_at: "t", chosen_version: 1, chosen: [c("1a", 0)], chosen_by: "owner" };
  const compose = async (before, now, assembles = false) => {
    const supabase = fakeSupabase({ campaign_concepts: now });
    const conversation = { metadata: supabase.row.metadata };
    const doc = await composeStepDocument({
      io: { supabase, userId: "u1", conversationId: "c1", conversation }, productId: "p1",
      before: stepSnapshot({ concepts: before }), assembles,
    });
    return { doc, row: supabase.row.metadata };
  };

  it("asks about the pictures, and records asking, when this turn recorded the pick", async () => {
    const { doc, row } = await compose(up, chosen);
    expect(doc).toContain("Want to talk through the pictures together");
    expect(row.campaign_images).toMatchObject({ product_id: "p1", concept_ids: ["1a"], choices: [] });
  });

  it("sends nothing of its own on a turn that recorded nothing", async () => {
    expect((await compose(up, up)).doc).toBe("");
  });

  // The picture question is fixed, so a turn that opens the step needs no model at all.
  it("assembles the picture question with no model when the pick came in by tap", async () => {
    const { doc } = await compose(chosen, chosen, true);
    expect(doc).toContain("Want to talk through the pictures together");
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
