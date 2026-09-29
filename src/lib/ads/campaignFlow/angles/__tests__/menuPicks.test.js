/**
 * One pick from the angle menu: the concepts ride under each angle, and keeping one is how
 * an angle gets chosen (owner call 2026-09-28).
 */
import { describe, it, expect } from "vitest";
import { menuConcepts, defaultPicks, anglesOf, conceptsOnMenu, pickReply } from "../menuPicks";
import { idsOnlyReply } from "../../concepts/conceptsRecord";
import { renderAngleOptionsDocument } from "../../prompt/renderAngleOptionsDocument";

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
  it("are numbered by the menu's order, so 2b is option 2's second line", () => {
    expect(concepts.map((c) => c.id)).toEqual(["1a", "1b", "2a", "2b", "3a", "3b", "4a", "4b", "5a", "5b"]);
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
    expect(picked.map((c) => c.id)).toEqual(["1a", "2a"]);
    expect(anglesOf(picked, options).map((o) => o.label)).toEqual(["One", "Two"]);
  });

  it("chooses the angles the owner's ads argue, in the menu's order", () => {
    const picked = ["4b", "1a", "4a"].map((id) => concepts.find((c) => c.id === id));
    expect(anglesOf(picked, options).map((o) => o.label)).toEqual(["One", "Four"]);
  });
});

describe("the picker's reply", () => {
  it("is a reply the server records without a model", () => {
    expect(pickReply(["1a"])).toBe("Run 1a");
    expect(pickReply(["1a", "2b", "3a"])).toBe("Run 1a, 2b and 3a");
    expect(idsOnlyReply(pickReply(["1a", "2b", "3a"]), concepts)).toEqual(["1a", "2b", "3a"]);
  });
});

describe("the menu message", () => {
  const doc = renderAngleOptionsDocument({ anglePick, concepts: conceptsRecord("2026-09-28T10:00:01Z"), research });

  it("hands the composer every angle with its lines, Blot's picks checked", () => {
    const pick = pickData(doc);
    expect(pick.groups.map((g) => g.label)).toEqual(["One", "Two", "Three", "Four", "Five"]);
    expect(pick.groups[1].items).toEqual([{ id: "2a", text: "Two first" }, { id: "2b", text: "Two second" }]);
    expect(pick.picked).toEqual(["1a", "2a"]);
    expect(pick.max).toBe(2);
  });

  // The picker is the list and the answer, so nothing repeats it as prose or as a tab.
  it("says what it is asking and why, without a second list or a tab", () => {
    expect(doc).toContain("Here's the buyer I'm writing these for.");
    expect(doc).toContain("An angle is the reason an ad gives this buyer to act");
    expect(doc).toContain("I've checked the 2 I'd run");
    expect(doc).not.toContain("/action/say");
    expect(doc).not.toContain("1. **One**");
  });

  it("keeps the old layout for a menu put up before menus carried lines", () => {
    const old = renderAngleOptionsDocument({ anglePick, concepts: null, research });
    expect(old).toContain("1. **One**");
    expect(old).not.toContain("blot-pick");
  });
});
