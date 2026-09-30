/**
 * One pick from the angle menu: the concepts ride under each angle, and keeping one is how
 * an angle gets chosen (owner call 2026-09-28).
 */
import { describe, it, expect } from "vitest";
import { menuConcepts, defaultPicks, anglesOf, conceptsOnMenu, pickReply } from "../menuPicks";
import { idsOnlyReply } from "../../concepts/conceptsRecord";
import { renderAngleOptionsDocument } from "../../prompt/renderAngleOptionsDocument";
import { renderPhaseBrief } from "../../prompt/phaseBrief";
import { PHASES } from "../../phase";

const option = (label) => ({
  label, argument: "a", buyer_reason: "b", angle_strategy: "pain", awareness: "problem_aware",
  concepts: [{ hook: `${label} first`, idea: "i" }, { hook: `${label} second`, idea: "i" }],
});
const options = ["One", "Two", "Three", "Four", "Five"].map(option);
const concepts = menuConcepts(options);
// No budget on record: the ceiling falls back to two ads.
const research = null;

const anglePick = { current: 1, versions: [{ n: 1, at: "2026-09-28T10:00:00Z", options, buyer_read: "Founders." }] };
const conceptsRecord = (at) => ({ current: 1, versions: [{ n: 1, at, concepts }] });
const pickData = (doc) => JSON.parse(doc.match(/```blot-pick\n(.*)\n```/)[1]);

describe("the menu's concepts", () => {
  // Owner call 2026-09-29: plain numbers across the whole menu, in its order.
  it("are numbered 1, 2, 3 in the menu's order, so 4 is option 2's second line", () => {
    expect(concepts.map((c) => c.id)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    expect(concepts[3]).toMatchObject({ angle: "Two", hook: "Two second", angle_index: 1 });
  });

  it("belong to the menu only when written with it or after", () => {
    expect(conceptsOnMenu(anglePick, conceptsRecord("2026-09-28T10:00:01Z"))).toHaveLength(10);
    expect(conceptsOnMenu(anglePick, conceptsRecord("2026-09-27T10:00:00Z"))).toEqual([]);
    expect(conceptsOnMenu(anglePick, null)).toEqual([]);
  });
});

describe("Blot's own pick", () => {
  it("takes the top angles the budget tests, the strongest line of each", () => {
    const picked = defaultPicks(concepts, research, options.length);
    expect(picked.map((c) => c.id)).toEqual(["1", "3"]);
    expect(anglesOf(picked, options).map((o) => o.label)).toEqual(["One", "Two"]);
  });

  it("chooses the angles the owner's ads argue, in the menu's order", () => {
    const picked = ["8", "1", "7"].map((id) => concepts.find((c) => c.id === id));
    expect(anglesOf(picked, options).map((o) => o.label)).toEqual(["One", "Four"]);
  });
});

describe("the picker's reply", () => {
  it("is a reply the server records without a model", () => {
    expect(pickReply(["1"])).toBe("Run 1");
    expect(pickReply(["1", "4", "10"])).toBe("Run 1, 4 and 10");
    expect(idsOnlyReply(pickReply(["1", "4", "10"]), concepts)).toEqual(["1", "4", "10"]);
  });
});

describe("the menu message", () => {
  const doc = renderAngleOptionsDocument({ anglePick, concepts: conceptsRecord("2026-09-28T10:00:01Z"), research });

  /**
   * ⚠️ OWNER CALL 2026-09-29: CONCEPTS ONLY, ONE FLAT LIST. The angles stay behind the scenes
   * (results are read by them); the owner sees the lines they are choosing between.
   */
  it("hands the composer one flat list of concepts, Blot's picks checked", () => {
    const pick = pickData(doc);
    expect(pick.groups).toHaveLength(1);
    expect(pick.groups[0].label).toBe("");
    expect(pick.groups[0].items.slice(2, 4)).toEqual([{ id: "3", text: "Two first" }, { id: "4", text: "Two second" }]);
    expect(pick.picked).toEqual(["1", "3"]);
    expect(pick.max).toBe(2);
    expect(pick.verb).toBe("Generate");
    expect(pick.pictures).toEqual({ verb: "Use", line: "I have pictures in mind for these." });
    expect(pick.more).toBe("Show me 5 more angles");
    expect(pick.ideas).toBe(true);
  });

  // The picker is the list and the answer, so nothing repeats it as prose or as a tab.
  it("asks how they want to advertise and how many, without a second list or a tab", () => {
    expect(doc).toContain("**How would you like to advertise?**");
    expect(doc).toContain("Select 2 angles you'd like to test");
    expect(doc).not.toContain("/action/say");
    expect(doc).not.toContain("1. **One**");
  });

  it("asks only for the missing ads when the owner's own already fill some", () => {
    const ownAds = { version: 1, product_id: "p1", asked_at: "t", answer: "shared", asset_ids: ["a1"], reconcile: { own_count: 1, decision: "fill" } };
    const fill = renderAngleOptionsDocument({ anglePick, concepts: conceptsRecord("2026-09-28T10:00:01Z"), research, ownAds });
    expect(fill).toContain("Since you already shared 1, pick another angle");
    expect(pickData(fill).max).toBe(1);
    expect(pickData(fill).picked).toHaveLength(1);
  });

  // Esc closed it and the owner asked for it back (show_angle_picker): the same list, new opener.
  it("puts the same menu back up on request, without the first reply's opener", () => {
    const again = renderAngleOptionsDocument({ anglePick, concepts: conceptsRecord("2026-09-28T10:00:01Z"), research, again: true });
    expect(again).toContain("Here they are again.");
    expect(pickData(again)).toEqual(pickData(doc));
  });

  it("keeps the old layout for a menu put up before menus carried lines", () => {
    const old = renderAngleOptionsDocument({ anglePick, concepts: null, research });
    expect(old).toContain("1. **One**");
    expect(old).not.toContain("blot-pick");
  });
});

// Dogfood 2026-09-29: "more" is written against what is up, so the brief lists it.
describe("the angle step's brief", () => {
  it("lists every line on the checklist, by id", () => {
    const brief = renderPhaseBrief(PHASES.ANGLE_PICK, { anglePick, concepts: conceptsRecord("2026-09-28T10:00:01Z") });
    expect(brief).toContain("ON THE CHECKLIST NOW (10):");
    expect(brief).toContain("4. [Two] Two second");
  });
});
