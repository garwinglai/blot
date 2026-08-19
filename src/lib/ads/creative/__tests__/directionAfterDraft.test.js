import { describe, it, expect } from "vitest";
import {
  redrawsThatNeverHappened,
  scenesDraftedAfterOwnerSpoke,
} from "../directionAfterDraft";

/**
 * ⚠️ TWO LIVE FAILURES, ONE DEFECT. Blot understood both requests perfectly and said
 * so, then skipped the work — so the old word-list gate was solving a problem that
 * never existed, and missed the bigger case because "copy" and "branding" are on no
 * list. What is checked now is whether the claimed redraw actually happened.
 */
const user = (at) => ({ role: "user", content: "x", created_at: at });
const shot = (ad_index, drafted_at) => ({ ad_index, drafted_at });

// conv f54c1e75, verbatim timings.
const REPLICATION = {
  history: [user("2026-08-19T05:49:05.000Z"), user("2026-08-19T05:53:56.000Z"), user("2026-08-19T05:55:21.000Z")],
  scenes: [shot(0, "2026-08-19T05:49:44.500Z"), shot(1, "2026-08-19T05:49:44.500Z")],
};

describe("redrawsThatNeverHappened", () => {
  it("catches the redraw Blot said it made and did not", () => {
    // "Ad 1 is updated to copy that layout exactly" — drafted_at never moved.
    expect(redrawsThatNeverHappened(REPLICATION.scenes, REPLICATION.history, [0])).toEqual([0]);
  });

  it("passes a redraw that actually happened", () => {
    const redrawn = [shot(0, "2026-08-19T05:54:10.000Z"), REPLICATION.scenes[1]];
    expect(redrawsThatNeverHappened(redrawn, REPLICATION.history, [0])).toEqual([]);
  });

  // ⚠️ THE COMMON CASE, and it must stay silent. Every confirm has an owner message
  // after the draft — that is what "looks good" IS.
  it("says nothing about a plain approval, where nothing was claimed", () => {
    expect(redrawsThatNeverHappened(REPLICATION.scenes, REPLICATION.history, [])).toEqual([]);
    expect(redrawsThatNeverHappened(REPLICATION.scenes, REPLICATION.history, null)).toEqual([]);
  });

  it("only judges the ads that were claimed", () => {
    expect(redrawsThatNeverHappened(REPLICATION.scenes, REPLICATION.history, [1])).toEqual([1]);
    const mixed = [shot(0, "2026-08-19T05:54:10.000Z"), REPLICATION.scenes[1]];
    expect(redrawsThatNeverHappened(mixed, REPLICATION.history, [0, 1])).toEqual([1]);
  });

  /**
   * ⚠️ FAILS OPEN. A check that cannot run must never block a legitimate approval —
   * same contract as ownerQuote and shotWasOnTheRecord.
   */
  it("fails open without the timestamps to judge on", () => {
    expect(redrawsThatNeverHappened(REPLICATION.scenes, [], [0])).toEqual([]);
    expect(redrawsThatNeverHappened(REPLICATION.scenes, null, [0])).toEqual([]);
    // One user message: there is no earlier message for direction to have arrived in.
    expect(redrawsThatNeverHappened(REPLICATION.scenes, [user("2026-08-19T05:55:21.000Z")], [0])).toEqual([]);
    expect(redrawsThatNeverHappened([shot(0, "not-a-date")], REPLICATION.history, [0])).toEqual([]);
    expect(redrawsThatNeverHappened(null, REPLICATION.history, [0])).toEqual([]);
  });

  // ⚠️ NO VOCABULARY, and that is the point. The owner's wording never reaches this.
  it("does not depend on what the owner said", () => {
    const odd = REPLICATION.history.map((m) => ({ ...m, content: "zzz qqq" }));
    expect(redrawsThatNeverHappened(REPLICATION.scenes, odd, [0])).toEqual([0]);
  });
});

describe("scenesDraftedAfterOwnerSpoke", () => {
  /**
   * The live sequence, 2026-08-18. Blot described three pictures it had not
   * drafted, the owner approved them, and the art director ran 19 seconds later.
   */
  it("catches a shot drafted after the owner said build it", () => {
    const scenes = [
      { ad_index: 0, drafted_at: "2026-08-18T23:06:01.780Z" },
      { ad_index: 1, drafted_at: "2026-08-18T23:06:01.780Z" },
    ];
    const history = [
      { role: "user", content: "Great, build it", created_at: "2026-08-18T23:05:42.391Z" },
    ];
    expect(scenesDraftedAfterOwnerSpoke(scenes, history)).toEqual([0, 1]);
  });

  it("passes the normal order: drafted, shown, then approved", () => {
    const scenes = [{ ad_index: 0, drafted_at: "2026-08-18T23:06:01.780Z" }];
    const history = [
      { role: "user", content: "here are my three angles", created_at: "2026-08-18T23:04:21.158Z" },
      { role: "assistant", content: "Here are the three shots.", created_at: "2026-08-18T23:06:07.000Z" },
      { role: "user", content: "looks good, go", created_at: "2026-08-18T23:07:10.000Z" },
    ];
    expect(scenesDraftedAfterOwnerSpoke(scenes, history)).toEqual([]);
  });

  it("reads the owner's LATEST message, not their first", () => {
    const scenes = [{ ad_index: 0, drafted_at: "2026-08-18T23:06:01.000Z" }];
    const history = [
      { role: "user", content: "start", created_at: "2026-08-18T23:00:00.000Z" },
      { role: "user", content: "build it", created_at: "2026-08-18T23:05:42.000Z" },
    ];
    expect(scenesDraftedAfterOwnerSpoke(scenes, history)).toEqual([0]);
  });

  it("ignores what Blot said — only the owner's clock counts", () => {
    const scenes = [{ ad_index: 0, drafted_at: "2026-08-18T23:06:01.000Z" }];
    const history = [
      { role: "user", content: "build it", created_at: "2026-08-18T23:05:42.000Z" },
      { role: "assistant", content: "Drafting now.", created_at: "2026-08-18T23:07:00.000Z" },
    ];
    expect(scenesDraftedAfterOwnerSpoke(scenes, history)).toEqual([0]);
  });

  it("names only the shots that are actually new", () => {
    const scenes = [
      { ad_index: 0, drafted_at: "2026-08-18T23:00:00.000Z" },
      { ad_index: 1, drafted_at: "2026-08-18T23:06:01.000Z" },
    ];
    const history = [{ role: "user", content: "go", created_at: "2026-08-18T23:05:42.000Z" }];
    expect(scenesDraftedAfterOwnerSpoke(scenes, history)).toEqual([1]);
  });

  it("fails open with no timestamps anywhere", () => {
    expect(scenesDraftedAfterOwnerSpoke(
      [{ ad_index: 0, drafted_at: "2026-08-18T23:06:01.000Z" }],
      [{ role: "user", content: "go" }],
    )).toEqual([]);
    expect(scenesDraftedAfterOwnerSpoke([{ ad_index: 0, drafted_at: null }], [
      { role: "user", content: "go", created_at: "2026-08-18T23:05:42.000Z" },
    ])).toEqual([]);
    expect(scenesDraftedAfterOwnerSpoke([], [])).toEqual([]);
  });
});
