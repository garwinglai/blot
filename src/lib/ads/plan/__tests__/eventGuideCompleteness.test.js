import { describe, it, expect } from "vitest";
import { EVENT_GUIDE } from "../optimizationEventLabels";
import { optimizationEventOptions } from "../resolveOptimization";

const OBJECTIVES = ["SALES", "LEADS", "TRAFFIC", "AWARENESS", "ENGAGEMENT"];
const ALL = [...new Set(OBJECTIVES.flatMap((o) => optimizationEventOptions(o)))];

/**
 * The strategist's menu used to be bare enum names, which left the list's ORDER
 * as the only thing distinguishing the options — so ordering it was, silently,
 * recommending. The replacement is per-event facts, which only works if every
 * event has them: a missing entry silently degrades back to a naked name, and
 * back to position deciding.
 */
describe("every legal event reaches the strategist with facts attached", () => {
  it("covers every event across every objective", () => {
    const missing = ALL.filter((e) => !EVENT_GUIDE[e]);
    expect(missing).toEqual([]);
  });

  it("gives each one what it is, its signal, and its volume", () => {
    for (const event of ALL) {
      const g = EVENT_GUIDE[event];
      expect(g.what, `${event}.what`).toBeTruthy();
      expect(g.signal, `${event}.signal`).toBeTruthy();
      expect(g.volume, `${event}.volume`).toBeTruthy();
    }
  });

  it("has no entries for events no objective can push", () => {
    // A guide entry for a dead event is a menu item that can never be chosen.
    expect(Object.keys(EVENT_GUIDE).filter((e) => !ALL.includes(e))).toEqual([]);
  });
});
