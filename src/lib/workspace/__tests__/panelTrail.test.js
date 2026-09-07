import { describe, it, expect } from "vitest";
import {
  EMPTY_TRAIL, EMPTY_PLACE, MAX_TRAIL, placeKey,
  visit, land, stepBack, stepForward, clearTrail, peekBack, peekForward,
} from "../panelTrail";

const place = (panel, data = {}, rest = {}) => ({ ...EMPTY_PLACE, panel, data, ...rest });

// Walk a list of places the way openPanel does.
const walk = (...panels) =>
  panels.reduce((t, p) => visit(t, typeof p === "string" ? place(p) : p), EMPTY_TRAIL);

const backPanels = (t) => t.back.map((e) => e.panel);
const forwardPanels = (t) => t.forward.map((e) => e.panel);

describe("panelTrail", () => {
  describe("the back stack accumulates", () => {
    it("keeps every place behind the user, oldest first", () => {
      const t = walk("products", "research", "assets", "campaigns");
      expect(backPanels(t)).toEqual(["products", "research", "assets"]);
      expect(t.current.panel).toBe("campaigns");
    });

    it("stays walkable all the way home, one step at a time", () => {
      let t = walk("products", "research", "assets", "campaigns");
      const landed = [];
      for (let i = 0; i < 3; i++) {
        const moved = stepBack(t);
        t = moved.trail;
        landed.push(moved.entry.panel);
      }
      expect(landed).toEqual(["assets", "research", "products"]);
      expect(peekBack(t)).toBeNull();
      // Everything walked past is now reachable going the other way.
      expect(forwardPanels(t)).toEqual(["campaigns", "assets", "research"]);
    });

    it("does not stack a step for reopening the same place", () => {
      const t = walk("products", "products", "products");
      expect(t.back).toHaveLength(0);
      expect(t.current.panel).toBe("products");
    });

    it("treats a different sub-view of the same panel as its own place", () => {
      const t = walk(
        place("campaigns", { campaignId: "a" }),
        place("campaigns", { campaignId: "b" }),
      );
      expect(t.back).toHaveLength(1);
      expect(t.back[0].data.campaignId).toBe("a");
    });

    it("ignores decoration when deciding what counts as a move", () => {
      const t = walk(
        place("campaigns", { campaignId: "a", campaignName: "Ellie Pad" }),
        place("campaigns", { campaignId: "a", campaignName: "Ellie Pad (renamed)" }),
      );
      expect(t.back).toHaveLength(0);
    });

    it("caps at MAX_TRAIL, dropping the oldest steps", () => {
      const total = MAX_TRAIL + 5;
      const many = Array.from({ length: total }, (_, i) => place("campaigns", { campaignId: `c${i}` }));
      const t = walk(...many);
      expect(t.back).toHaveLength(MAX_TRAIL);
      // The last place walked is `current`, so back holds total-1 steps capped to
      // the newest MAX_TRAIL: c4..c23. c0..c3 fell off the bottom.
      expect(t.back[0].data.campaignId).toBe(`c${total - 1 - MAX_TRAIL}`);
      expect(t.back.at(-1).data.campaignId).toBe(`c${total - 2}`);
      expect(t.current.data.campaignId).toBe(`c${total - 1}`);
    });
  });

  /**
   * The reason the trail was generalised: a panel acting on itself used to be
   * invisible, so two Ad Library searches were one place and Back walked past
   * both of them.
   */
  describe("a panel's own view is part of the place", () => {
    it("counts a second search as a second place", () => {
      const t = walk(
        place("research", {}, { view: { term: "merino wool" } }),
        place("research", {}, { view: { term: "running socks" } }),
      );
      expect(t.back).toHaveLength(1);
      expect(peekBack(t).view.term).toBe("merino wool");
    });

    it("counts a filter over the same search as its own place", () => {
      const t = walk(
        place("research", {}, { view: { term: "socks", format: "all" } }),
        place("research", {}, { view: { term: "socks", format: "video" } }),
      );
      expect(t.back).toHaveLength(1);
    });

    it("does not stack the same view written in a different key order", () => {
      const t = walk(
        place("research", {}, { view: { term: "socks", format: "video" } }),
        place("research", {}, { view: { format: "video", term: "socks" } }),
      );
      expect(t.back).toHaveLength(0);
    });

    it("ignores the label, which is copy rather than identity", () => {
      const t = walk(
        place("research", {}, { view: { term: "socks", label: "“socks”" } }),
        place("research", {}, { view: { term: "socks", label: "Socks" } }),
      );
      expect(t.back).toHaveLength(0);
    });

    it("treats an empty value as no value, so a new view key is not a new past", () => {
      expect(placeKey(place("research", {}, { view: { term: "socks" } })))
        .toBe(placeKey(place("research", {}, { view: { term: "socks", pageId: "" } })));
    });
  });

  describe("the chat is part of the place too", () => {
    it("counts a conversation switch as a move", () => {
      const t = walk(
        place("campaigns", {}, { convId: "c1" }),
        place("campaigns", {}, { convId: "c2" }),
      );
      expect(t.back).toHaveLength(1);
      expect(peekBack(t).convId).toBe("c1");
    });

    it("counts closing the panel as a move, so Back reopens it", () => {
      const t = walk(place("research"), place(null, {}));
      expect(t.back).toHaveLength(1);
      expect(peekBack(t).panel).toBe("research");
    });
  });

  /**
   * ⚠️ listTab AND auditId WERE BOTH MISSING FROM THE KEY. Switching Campaigns
   * between On Meta and Drafts, and opening a second landing-page read, recorded
   * nothing at all — the moves happened and Back walked straight past them.
   */
  describe("every replayable panelData key is identity", () => {
    it("separates the Campaigns list tabs", () => {
      const t = walk(
        place("campaigns", { listTab: "live" }),
        place("campaigns", { listTab: "drafts" }),
      );
      expect(t.back).toHaveLength(1);
    });

    it("separates two landing page reads", () => {
      const t = walk(
        place("landing", { auditId: "a1" }),
        place("landing", { auditId: "a2" }),
      );
      expect(t.back).toHaveLength(1);
    });

    it("separates a draft from the live campaign of the same id", () => {
      const t = walk(
        place("campaigns", { campaignId: "x" }),
        place("campaigns", { campaignId: "x", draftView: true }),
      );
      expect(t.back).toHaveLength(1);
    });
  });

  describe("forward mirrors back", () => {
    it("hands back exactly what was stepped over", () => {
      let t = walk("products", "research", "assets");
      t = stepBack(t).trail;
      t = stepBack(t).trail;
      expect(t.current.panel).toBe("products");

      const f1 = stepForward(t);
      expect(f1.entry.panel).toBe("research");
      const f2 = stepForward(f1.trail);
      expect(f2.entry.panel).toBe("assets");
      expect(peekForward(f2.trail)).toBeNull();
      expect(backPanels(f2.trail)).toEqual(["products", "research"]);
    });

    it("round-trips to the same trail it started from", () => {
      const start = walk("products", "research", "assets");
      const there = stepBack(start).trail;
      const back = stepForward(there).trail;
      expect(back).toEqual(start);
    });
  });

  describe("a new move abandons the forward branch", () => {
    it("drops forward once the user strikes off somewhere else", () => {
      let t = walk("products", "research", "assets");
      t = stepBack(t).trail;
      expect(peekForward(t)).not.toBeNull();

      t = visit(t, place("settings"));
      expect(t.forward).toHaveLength(0);
      expect(peekForward(t)).toBeNull();
      // The place stepped back to is still behind the user.
      expect(backPanels(t)).toEqual(["products", "research"]);
    });

    /**
     * ⚠️ A NO-OP IS NOT A MOVE, SO IT MUST NOT KILL FORWARD. Every panel re-open
     * runs through visit, and clicking the rail row for the panel already on
     * screen used to wipe the forward branch — a control disappearing for a
     * click that changed nothing on screen.
     */
    it("keeps forward when the visit lands where the user already is", () => {
      let t = walk("products", "research");
      t = stepBack(t).trail;
      t = visit(t, place("products"));
      expect(peekForward(t)).not.toBeNull();
      expect(peekForward(t).panel).toBe("research");
    });
  });

  describe("edges", () => {
    it("refuses to step past either end", () => {
      expect(stepBack(EMPTY_TRAIL)).toBeNull();
      expect(stepForward(EMPTY_TRAIL)).toBeNull();
      const one = walk("products");
      expect(stepBack(one)).toBeNull();
    });

    it("does not stack the very first open", () => {
      const t = walk("products");
      expect(t.back).toHaveLength(0);
      expect(peekBack(t)).toBeNull();
    });

    it("a URL restore is a place, not a step", () => {
      const t = land(EMPTY_TRAIL, place("plan", { campaignId: "x" }));
      expect(t.back).toHaveLength(0);
      expect(t.current.panel).toBe("plan");
      // ...and the next real move can go back to it.
      expect(peekBack(visit(t, place("products")))).toEqual(place("plan", { campaignId: "x" }));
    });

    it("a land inside a panel updates where you are without stacking", () => {
      let t = walk("research");
      t = land(t, { ...t.current, view: { term: "socks" } });
      expect(t.back).toHaveLength(0);
      expect(t.current.view.term).toBe("socks");
      // The first real search after it has somewhere to come back to.
      t = visit(t, { ...t.current, view: { term: "wool" } });
      expect(peekBack(t).view.term).toBe("socks");
    });

    it("clearing wipes both stacks AND the current place", () => {
      let t = walk("products", "research", "assets");
      t = stepBack(t).trail;
      t = clearTrail();
      expect(t).toEqual(EMPTY_TRAIL);
      const reopened = visit(t, place("campaigns"));
      expect(peekBack(reopened)).toBeNull();
      expect(peekForward(reopened)).toBeNull();
    });

    it("never mutates the trail it was handed", () => {
      const t = walk("products", "research");
      const snapshot = JSON.parse(JSON.stringify(t));
      visit(t, place("assets"));
      stepBack(t);
      stepForward(t);
      expect(t).toEqual(snapshot);
    });
  });
});
