import { describe, it, expect } from "vitest";
import {
  unansweredDirection,
  scenesWithUnansweredDirection,
  scenesDraftedAfterOwnerSpoke,
} from "../directionAfterDraft";

const DRAFTED = "2026-08-18T22:01:24.000Z";
const before = (content) => ({ role: "user", content, created_at: "2026-08-18T22:00:00.000Z" });
const after = (content) => ({ role: "user", content, created_at: "2026-08-18T22:02:00.000Z" });
const blot = (content) => ({ role: "assistant", content, created_at: "2026-08-18T22:02:30.000Z" });

// The scene as it was actually approved and rendered on 2026-08-18.
const VIOLET_SCENE =
  "Flat brand-colour field, edge to edge, in deep muted violet (#795DA5) — no photography, "
  + "no device, no interface. The headline \"Still losing money on Meta ads?\" is set large "
  + "across the upper two-thirds in bold sans-serif, type in warm salmon-peach (#F4A798).";

describe("unansweredDirection", () => {
  it("catches the direction that was promised and never made", () => {
    const out = unansweredDirection({
      scene: VIOLET_SCENE,
      since: DRAFTED,
      history: [after("for ad 2 and 3, i want lighter colors for the background.")],
    });
    expect(out).toContain("lighter");
  });

  it("does not accept Blot's promise as the change", () => {
    // Blot said "soft blush or off-white field" and then approved the violet shot.
    // Only the owner's words start the clock, so the assistant turn alone is nothing.
    expect(unansweredDirection({
      scene: VIOLET_SCENE,
      since: DRAFTED,
      history: [blot("Got it — soft blush or off-white field, headline in deep violet.")],
    })).toEqual([]);
  });

  it("lets a plain approval through, which is the whole point", () => {
    for (const word of ["yes", "looks good", "build it", "go ahead", "perfect, ship it"]) {
      expect(unansweredDirection({ scene: VIOLET_SCENE, since: DRAFTED, history: [after(word)] })).toEqual([]);
    }
  });

  it("ignores direction the owner gave BEFORE the shot was drafted", () => {
    expect(unansweredDirection({
      scene: VIOLET_SCENE,
      since: DRAFTED,
      history: [before("i want lighter colors for the background")],
    })).toEqual([]);
  });

  it("stays quiet when the scene already answers the word they used", () => {
    expect(unansweredDirection({
      scene: "A clean white card on a light cream field, the product centred.",
      since: DRAFTED,
      history: [after("use a cream background")],
    })).toEqual([]);
  });

  it("fails open with no timestamp, no history, or an unparseable one", () => {
    expect(unansweredDirection({ scene: VIOLET_SCENE, since: null, history: [after("lighter please")] })).toEqual([]);
    expect(unansweredDirection({ scene: VIOLET_SCENE, since: "not-a-date", history: [after("lighter")] })).toEqual([]);
    expect(unansweredDirection({ scene: VIOLET_SCENE, since: DRAFTED, history: [] })).toEqual([]);
    expect(unansweredDirection({ scene: "", since: DRAFTED, history: [after("lighter")] })).toEqual([]);
  });

  it("ignores a message with no timestamp rather than guessing when it was said", () => {
    expect(unansweredDirection({
      scene: VIOLET_SCENE,
      since: DRAFTED,
      history: [{ role: "user", content: "make it lighter" }],
    })).toEqual([]);
  });
});

describe("scenesWithUnansweredDirection", () => {
  it("names only the shots the direction actually lands on", () => {
    const scenes = [
      // A replication of the owner's own image: no palette of its own to lighten.
      { ad_index: 0, scene: "Your shared ad's exact layout, with Blot branding swapped in.", drafted_at: DRAFTED, reference_asset_id: "asset-1" },
      { ad_index: 1, scene: VIOLET_SCENE, drafted_at: DRAFTED },
    ];
    const out = scenesWithUnansweredDirection(scenes, [after("i want a lighter background on the second one")]);
    expect(out.map((s) => s.ad_index)).toEqual([1]);
    expect(out[0].unanswered).toContain("lighter");
  });

  it("leaves an exact replication alone — it has no palette of its own", () => {
    const scenes = [{
      ad_index: 0,
      scene: "Your shared ad's exact layout, with Blot branding swapped in.",
      drafted_at: DRAFTED,
      reference_asset_id: "asset-1",
    }];
    expect(scenesWithUnansweredDirection(scenes, [after("lighter colors for the background")])).toEqual([]);
  });

  it("ignores a qualifier that names nothing in the frame", () => {
    expect(scenesWithUnansweredDirection(
      [{ ad_index: 0, scene: VIOLET_SCENE, drafted_at: DRAFTED }],
      [after("can we go bigger on the daily budget")],
    )).toEqual([]);
  });

  it("is empty for an empty or missing set", () => {
    expect(scenesWithUnansweredDirection([], [after("lighter")])).toEqual([]);
    expect(scenesWithUnansweredDirection(null, [after("lighter")])).toEqual([]);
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
