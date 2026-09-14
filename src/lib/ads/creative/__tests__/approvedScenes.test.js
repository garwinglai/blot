/**
 * Owner-approved image prompts, and the invalidation that keeps them honest.
 */

import { describe, it, expect, vi } from "vitest";
import {
  angleHash,
  readApprovedScenes,
  pickApprovedScene,
  unapprovedAdIndexes,
  mergeApprovedScenes,
  invalidateStaleScenes,
  persistApprovedScenes,
  renderAdScenesBlock,
  APPROVED_SCENES_KEY,
} from "../approvedScenes";

const ANGLE = { label: "Won't leak", hook: "Your floors survive", buyer_reason: "fear of ruined hardwood" };
const scene = (over = {}) => ({
  ad_index: 0,
  scene: "a close crop of the pad on hardwood",
  angle_hash: angleHash(ANGLE),
  approved_at: "2026-08-11T00:00:00.000Z",
  source: "blot",
  ...over,
});

describe("angleHash", () => {
  it("is stable for the same argument", () => {
    expect(angleHash(ANGLE)).toBe(angleHash({ ...ANGLE }));
  });

  it("ignores case and surrounding whitespace", () => {
    expect(angleHash(ANGLE)).toBe(angleHash({
      label: "  WON'T LEAK ", hook: "Your Floors Survive", buyer_reason: "FEAR of ruined hardwood",
    }));
  });

  it("changes when the label, hook, or reason changes", () => {
    expect(angleHash({ ...ANGLE, label: "Saves time" })).not.toBe(angleHash(ANGLE));
    expect(angleHash({ ...ANGLE, hook: "different opener" })).not.toBe(angleHash(ANGLE));
    expect(angleHash({ ...ANGLE, buyer_reason: "different reason" })).not.toBe(angleHash(ANGLE));
  });

  it("does NOT change for fields that don't affect the picture's job", () => {
    // ad_count_in_angle and recommended_format move for reasons unrelated to the
    // shot; hashing them would throw away approvals for free.
    expect(angleHash({ ...ANGLE, ad_count_in_angle: 3, recommended_format: "video" }))
      .toBe(angleHash(ANGLE));
  });

  it("survives a missing or empty angle", () => {
    expect(typeof angleHash({})).toBe("string");
    expect(typeof angleHash(null)).toBe("string");
  });
});

describe("readApprovedScenes", () => {
  it("returns [] for a conversation with no metadata", () => {
    expect(readApprovedScenes(null)).toEqual([]);
    expect(readApprovedScenes({})).toEqual([]);
    expect(readApprovedScenes({ metadata: {} })).toEqual([]);
  });

  it("drops malformed entries rather than trusting them", () => {
    const out = readApprovedScenes({
      metadata: {
        [APPROVED_SCENES_KEY]: {
          scenes: [
            scene(),
            { ad_index: 1 },                    // no scene text
            { scene: "orphan" },                // no index
            { ad_index: -1, scene: "negative" },
            null,
          ],
        },
      },
    });
    expect(out).toHaveLength(1);
    expect(out[0].ad_index).toBe(0);
  });

  it("normalizes source to blot unless it is explicitly user_edited", () => {
    const out = readApprovedScenes({
      metadata: { [APPROVED_SCENES_KEY]: { scenes: [scene({ source: "nonsense" })] } },
    });
    expect(out[0].source).toBe("blot");
  });
});

describe("pickApprovedScene", () => {
  const scenes = [scene(), scene({ ad_index: 1, angle_hash: "othershash" })];

  it("finds the scene for an ad", () => {
    expect(pickApprovedScene(scenes, 0)?.scene).toBe("a close crop of the pad on hardwood");
  });

  it("returns null for an ad with none", () => {
    expect(pickApprovedScene(scenes, 9)).toBeNull();
  });

  it("returns null when the angle no longer matches — THE INVALIDATION", () => {
    expect(pickApprovedScene(scenes, 0, ANGLE)).not.toBeNull();
    expect(pickApprovedScene(scenes, 0, { ...ANGLE, label: "Saves time" })).toBeNull();
  });

  it("skips the check when no angle is supplied", () => {
    // A carousel card mid-build has the approval but not the angle to hand.
    expect(pickApprovedScene(scenes, 1)).not.toBeNull();
  });

  it("matches card_index for carousels, and keeps cards distinct from the ad", () => {
    const cards = [scene({ card_index: 0 }), scene({ card_index: 1, scene: "card two" })];
    expect(pickApprovedScene(cards, 0, null, 1)?.scene).toBe("card two");
    // A cardless lookup must NOT match a card's approval.
    expect(pickApprovedScene(cards, 0, null, null)).toBeNull();
  });
});

describe("unapprovedAdIndexes", () => {
  it("lists the ads still needing a shot", () => {
    const scenes = [scene()];
    const ads = [{ ad_index: 0, angle: ANGLE }, { ad_index: 1, angle: ANGLE }];
    expect(unapprovedAdIndexes(scenes, ads)).toEqual([1]);
  });

  it("counts a stale approval as unapproved", () => {
    const ads = [{ ad_index: 0, angle: { ...ANGLE, label: "changed" } }];
    expect(unapprovedAdIndexes([scene()], ads)).toEqual([0]);
  });

  it("is empty when everything is approved and current", () => {
    expect(unapprovedAdIndexes([scene()], [{ ad_index: 0, angle: ANGLE }])).toEqual([]);
  });
});

describe("mergeApprovedScenes", () => {
  it("adds a new scene", () => {
    const { merged, changed } = mergeApprovedScenes([], [scene()]);
    expect(changed).toBe(true);
    expect(merged).toHaveLength(1);
  });

  it("REPLACES the scene for an ad — a revision is the new truth, not an addition", () => {
    const { merged, changed } = mergeApprovedScenes([scene()], [scene({ scene: "a different shot" })]);
    expect(changed).toBe(true);
    expect(merged).toHaveLength(1);
    expect(merged[0].scene).toBe("a different shot");
  });

  it("reports no change when the incoming scene is identical", () => {
    const { changed } = mergeApprovedScenes([scene()], [scene()]);
    expect(changed).toBe(false);
  });

  it("treats a new angle_hash on the same text as a change", () => {
    // Re-approving after an angle edit must re-stamp the hash or it stays stale.
    const { changed } = mergeApprovedScenes([scene()], [scene({ angle_hash: "newhash" })]);
    expect(changed).toBe(true);
  });

  it("keeps cards of one ad separate", () => {
    const { merged } = mergeApprovedScenes(
      [scene({ card_index: 0 })],
      [scene({ card_index: 1, scene: "card two" })],
    );
    expect(merged).toHaveLength(2);
  });

  it("sorts by ad then card so the block reads in order", () => {
    const { merged } = mergeApprovedScenes([], [
      scene({ ad_index: 2 }), scene({ ad_index: 0 }), scene({ ad_index: 1 }),
    ]);
    expect(merged.map((s) => s.ad_index)).toEqual([0, 1, 2]);
  });

  it("ignores an empty incoming list", () => {
    const { merged, changed } = mergeApprovedScenes([scene()], []);
    expect(changed).toBe(false);
    expect(merged).toHaveLength(1);
  });

  // ⚠️ Approving does not change the scene text or the hash — only the timestamp.
  // Comparing text and hash alone would report no change on an approval, skip the
  // write, and leave approved_at null, so the build keeps bouncing as unapproved.
  it("treats stamping approval on unchanged text as a CHANGE", () => {
    const draft = scene({ approved_at: null });
    const { merged, changed } = mergeApprovedScenes([draft], [{ ...draft, approved_at: "2026-08-11T00:00:00.000Z" }]);
    expect(changed).toBe(true);
    expect(merged[0].approved_at).toBe("2026-08-11T00:00:00.000Z");
  });

  it("reports no change when the same approval is re-sent", () => {
    const { changed } = mergeApprovedScenes([scene()], [scene()]);
    expect(changed).toBe(false);
  });
});

describe("renderAdScenesBlock", () => {
  // ⚠️ Blot's ONLY memory of the picture beat. A tool result dies at the end of its
  // turn, so without this block Blot re-drafts on the very turn the user approves.
  it("is empty when nothing has been drafted", () => {
    expect(renderAdScenesBlock([])).toBe("");
    expect(renderAdScenesBlock(null)).toBe("");
  });

  it("says a drafted shot is awaiting the user and routes to confirm_ad_scenes", () => {
    const block = renderAdScenesBlock([scene({ approved_at: null, angle_label: "Won't leak" })]);
    expect(block).toMatch(/Ad 1 \(ad_index 0\) — Won't leak: drafted, awaiting/);
    expect(block).toMatch(/confirm_ad_scenes NOW/);
    expect(block).toMatch(/Do NOT draft them again/);
  });

  it("numbers ads from 1 for the user and keeps the 0-based key beside it", () => {
    const block = renderAdScenesBlock([
      scene({ approved_at: null }),
      scene({ ad_index: 1, approved_at: null }),
    ]);
    expect(block).toMatch(/- Ad 1 \(ad_index 0\)/);
    expect(block).toMatch(/- Ad 2 \(ad_index 1\)/);
    expect(block).toMatch(/The shots for Ad 1 and Ad 2 have ALREADY/);
    expect(block).not.toMatch(/Ad 0/);
  });

  it("names the revise path so a change request doesn't redraw the whole set", () => {
    const block = renderAdScenesBlock([scene({ approved_at: null })]);
    expect(block).toMatch(/`revise`/);
    expect(block).toMatch(/that ad only/);
  });

  it("points at build_campaign once every shot is approved", () => {
    const block = renderAdScenesBlock([scene()]);
    expect(block).toMatch(/APPROVED/);
    expect(block).toMatch(/build_campaign/);
    expect(block).not.toMatch(/confirm_ad_scenes NOW/);
  });

  it("still asks for the outstanding ad when only some are approved", () => {
    const block = renderAdScenesBlock([scene(), scene({ ad_index: 1, approved_at: null })]);
    expect(block).toMatch(/confirm_ad_scenes NOW/);
    expect(block).not.toMatch(/Every shot is approved/);
  });

  it("does not dump the scene text — that is a re-describe waiting to happen", () => {
    const block = renderAdScenesBlock([scene({ approved_at: null })]);
    expect(block).not.toMatch(/close crop of the pad/);
  });
});

describe("invalidateStaleScenes", () => {
  it("drops the ad whose angle moved and keeps the rest", () => {
    const scenes = [scene(), scene({ ad_index: 1 })];
    const { merged, dropped } = invalidateStaleScenes(scenes, [
      { ad_index: 0, angle: ANGLE },
      { ad_index: 1, angle: { ...ANGLE, label: "changed" } },
    ]);
    expect(dropped).toEqual([1]);
    expect(merged.map((s) => s.ad_index)).toEqual([0]);
  });

  it("drops an ad that left the set entirely", () => {
    const { dropped } = invalidateStaleScenes([scene({ ad_index: 5 })], [{ ad_index: 0, angle: ANGLE }]);
    expect(dropped).toEqual([5]);
  });
});

describe("persistApprovedScenes", () => {
  function sb(existingMeta = {}, { readFails = false, writeFails = false } = {}) {
    const updates = [];
    const client = {
      from: () => ({
        select: () => ({
          eq: () => ({
            eq: () => ({
              maybeSingle: async () => (readFails
                ? { data: null, error: new Error("read failed") }
                : { data: { metadata: existingMeta }, error: null }),
            }),
          }),
        }),
        update: (patch) => {
          updates.push(patch);
          return { eq: () => ({ eq: async () => ({ error: writeFails ? new Error("nope") : null }) }) };
        },
      }),
      __updates: updates,
    };
    return client;
  }

  const args = (client, conversation) => ({
    supabase: client, userId: "u1", conversationId: "c1", conversation, scenes: [scene()],
  });

  it("writes the scenes onto conversation metadata", async () => {
    const client = sb({});
    const out = await persistApprovedScenes(args(client, { metadata: {} }));
    expect(out.persisted).toBe(true);
    expect(client.__updates[0].metadata[APPROVED_SCENES_KEY].scenes).toHaveLength(1);
  });

  it("PRESERVES every sibling metadata key", async () => {
    // The whole reason for fresh-read-before-write: a parallel turn's intake_state
    // or economics_pin must survive an approval write.
    const client = sb({ intake_state: { goal: "leads" }, shared_asset_ids: ["a1"], economics_pin: { x: 1 } });
    await persistApprovedScenes(args(client, { metadata: {} }));
    const meta = client.__updates[0].metadata;
    expect(meta.intake_state).toEqual({ goal: "leads" });
    expect(meta.shared_asset_ids).toEqual(["a1"]);
    expect(meta.economics_pin).toEqual({ x: 1 });
  });

  it("mirrors in-memory so the rest of the turn sees the approval", async () => {
    const conversation = { metadata: {} };
    await persistApprovedScenes(args(sb({}), conversation));
    expect(readApprovedScenes(conversation)).toHaveLength(1);
  });

  it("does not report persisted when the read fails", async () => {
    const out = await persistApprovedScenes(args(sb({}, { readFails: true }), { metadata: {} }));
    expect(out).toEqual({ persisted: false, skipped: "fresh_read_failed" });
  });

  it("does not report persisted when the write fails — a failed save is NOT consent", async () => {
    const out = await persistApprovedScenes(args(sb({}, { writeFails: true }), { metadata: {} }));
    expect(out).toEqual({ persisted: false, skipped: "write_failed" });
  });

  it("skips the write when nothing changed", async () => {
    const client = sb({ [APPROVED_SCENES_KEY]: { scenes: [scene()] } });
    const out = await persistApprovedScenes(args(client, { metadata: {} }));
    expect(out.skipped).toBe("no_change");
    expect(client.__updates).toHaveLength(0);
  });

  it("no-ops without a client, user, or conversation", async () => {
    expect((await persistApprovedScenes({ scenes: [scene()] })).persisted).toBe(false);
  });
});
