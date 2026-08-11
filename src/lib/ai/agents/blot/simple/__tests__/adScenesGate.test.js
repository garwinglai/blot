/**
 * propose_ad_scenes / confirm_ad_scenes — the picture beat (issue #8).
 *
 * The two properties that matter most here are structural, not cosmetic:
 *   1. N ads means N SEPARATE art-director calls. angleDirection.js records that one
 *      call shown every angle at once anchored and returned the same flat shot N
 *      times. Asserting the CALL COUNT is the only way to keep that from creeping
 *      back, because the output of a single call looks fine in isolation.
 *   2. Approval is a distinct act from drafting. A draft the owner never said go to
 *      must never read as consent, and a failed save must never read as approval.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const artDirectAd = vi.fn();
vi.mock("@/lib/ai/agents/blot/creativePhase/generation/artDirectAd", () => ({
  artDirectAd: (...a) => artDirectAd(...a),
}));

const fetchProductGrounding = vi.fn(async () => null);
vi.mock("@/lib/ai/shared/productImages", () => ({
  fetchProductGrounding: (...a) => fetchProductGrounding(...a),
}));

const persistApprovedScenes = vi.fn(async () => ({ persisted: true, count: 1 }));
vi.mock("@/lib/ads/creative/approvedScenes", async (orig) => {
  const actual = await orig();
  return { ...actual, persistApprovedScenes: (...a) => persistApprovedScenes(...a) };
});

const { createProposeAdScenesTool } = await import("../proposeAdScenes");
const { createConfirmAdScenesTool } = await import("../confirmAdScenes");
const { angleHash, mergeApprovedScenes } = await import("@/lib/ads/creative/approvedScenes");

/**
 * The mock has to MIRROR onto the conversation, because the real one does.
 *
 * confirm_ad_scenes verifies approval by re-reading the state rather than trusting a
 * return flag — deliberately, since the bug it exists to catch was a persist that
 * reported success-ish while approved_at stayed null. A mock that skips the mirror
 * doesn't just miss that; it makes the honest code look broken.
 */
const mirroringPersist = async ({ conversation, scenes }) => {
  const existing = conversation?.metadata?.approved_ad_scenes?.scenes || [];
  const { merged, changed } = mergeApprovedScenes(existing, scenes);
  if (!changed) return { persisted: false, skipped: "no_change" };
  if (conversation) {
    conversation.metadata = {
      ...(conversation.metadata || {}),
      approved_ad_scenes: { scenes: merged },
    };
  }
  return { persisted: true, count: merged.length };
};

const ANGLES = [
  { ad_index: 0, angle_label: "Automation", hook: "Ads that run themselves", buyer_reason: "drowning in manual work" },
  { ad_index: 1, angle_label: "Guarantee", hook: "You can't lose money", buyer_reason: "afraid spend is wasted" },
  { ad_index: 2, angle_label: "Agency cost", hook: "Stop paying 3k a month", buyer_reason: "agency is too expensive" },
];

const ctx = (over = {}) => ({
  supabase: {},
  userId: "u1",
  conversationId: "c1",
  conversation: { metadata: {} },
  brandKit: { business_name: "Blot", industry: "Technology & SaaS", target_audience: "founders" },
  ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  fetchProductGrounding.mockResolvedValue(null);
  persistApprovedScenes.mockImplementation(mirroringPersist);
  artDirectAd.mockImplementation(async ({ angle }) => ({
    prompt: `a shot for ${angle.label}`,
    direction_summary: null,
    summary: `${angle.label} in one line`,
  }));
});

describe("propose_ad_scenes", () => {
  it("drafts one scene per ad", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES }));
    expect(out.scenes).toHaveLength(3);
    expect(out.scenes.map((s) => s.ad_index)).toEqual([0, 1, 2]);
    expect(out.scenes[1].scene).toBe("a shot for Guarantee");
  });

  // ⚠️ THE LOAD-BEARING ASSERTION. One call writing three scenes produces three
  // versions of the same shot; the repo has the scar to prove it.
  it("issues N SEPARATE art-director calls, never one call for the set", async () => {
    await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES });
    expect(artDirectAd).toHaveBeenCalledTimes(3);
    const anglesSeen = artDirectAd.mock.calls.map(([a]) => a.angle.label);
    expect(anglesSeen.sort()).toEqual(["Agency cost", "Automation", "Guarantee"]);
    // Each call sees exactly ONE angle.
    for (const [a] of artDirectAd.mock.calls) expect(Array.isArray(a.angle)).toBe(false);
  });

  it("tells each ad which registers its siblings took, so the set spreads", async () => {
    await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES });
    for (const [a] of artDirectAd.mock.calls) {
      expect(Array.isArray(a.peerRegisters)).toBe(true);
      expect(a.peerRegisters).not.toContain(a.assignedRegister);
    }
    // Different ads get different starting shots.
    const assigned = artDirectAd.mock.calls.map(([a]) => a.assignedRegister);
    expect(new Set(assigned).size).toBe(3);
  });

  it("stamps the angle hash so a later angle edit can invalidate it", async () => {
    await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES });
    const saved = persistApprovedScenes.mock.calls[0][0].scenes;
    expect(saved[0].angle_hash).toBe(angleHash({
      label: "Automation", hook: "Ads that run themselves", buyer_reason: "drowning in manual work",
    }));
  });

  it("saves drafts UNAPPROVED — proposing is not consenting", async () => {
    await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES });
    const saved = persistApprovedScenes.mock.calls[0][0].scenes;
    for (const s of saved) expect(s.approved_at).toBeNull();
  });

  it("tells Blot to stop and not build in the same turn", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES }));
    expect(out.awaiting).toBe("user_confirmation");
    expect(out.say_to_user).toMatch(/STOP/);
    expect(out.say_to_user).toMatch(/Do not call build_campaign/i);
  });

  it("does not leak render plumbing into what the owner is shown", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES }));
    expect(out.say_to_user).toMatch(/no hex codes/i);
    expect(out.say_to_user).toMatch(/crop/i);
  });

  describe("revising one ad", () => {
    const withDrafts = () => ctx({
      conversation: {
        metadata: {
          approved_ad_scenes: {
            scenes: ANGLES.map((a) => ({
              ad_index: a.ad_index,
              scene: `a shot for ${a.angle_label}`,
              angle_label: a.angle_label,
              angle_hash: "h",
              approved_at: null,
              source: "blot",
            })),
          },
        },
      },
    });

    it("re-drafts ONLY the named ad", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withDrafts()).execute({
        ads: ANGLES,
        revise: { ad_index: 1, user_change: "show the refund landing, not the promise" },
      }));
      expect(artDirectAd).toHaveBeenCalledTimes(1);
      expect(artDirectAd.mock.calls[0][0].angle.label).toBe("Guarantee");
      expect(out.scenes).toHaveLength(1);
      expect(out.scenes[0].ad_index).toBe(1);
    });

    it("passes the user's words as a LOCK, not a suggestion", async () => {
      await createProposeAdScenesTool(withDrafts()).execute({
        ads: ANGLES,
        revise: { ad_index: 1, user_change: "show the refund landing" },
      });
      expect(artDirectAd.mock.calls[0][0].userScene).toBe("show the refund landing");
    });

    it("passes the shot being replaced, so a redraw isn't the same idea twice", async () => {
      await createProposeAdScenesTool(withDrafts()).execute({
        ads: ANGLES,
        revise: { ad_index: 1, user_change: "different" },
      });
      expect(artDirectAd.mock.calls[0][0].replacingDirection).toBe("a shot for Guarantee");
    });

    it("marks a revision as user_edited", async () => {
      await createProposeAdScenesTool(withDrafts()).execute({
        ads: ANGLES, revise: { ad_index: 1, user_change: "different" },
      });
      expect(persistApprovedScenes.mock.calls[0][0].scenes[0].source).toBe("user_edited");
    });

    it("works from the stored angle when the caller doesn't resend the set", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withDrafts()).execute({
        revise: { ad_index: 2, user_change: "make it a split screen" },
      }));
      expect(out.scenes[0].ad_index).toBe(2);
      expect(artDirectAd).toHaveBeenCalledTimes(1);
    });

    it("errors when asked to revise an ad that was never drafted", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(ctx()).execute({
        revise: { ad_index: 7, user_change: "x" },
      }));
      expect(out.error).toMatch(/No ad 7 to revise/);
      expect(artDirectAd).not.toHaveBeenCalled();
    });
  });

  it("reports the ads whose draft failed instead of quietly returning fewer", async () => {
    artDirectAd.mockImplementation(async ({ angle }) =>
      angle.label === "Guarantee" ? null : { prompt: `a shot for ${angle.label}` });
    const out = JSON.parse(await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES }));
    expect(out.scenes).toHaveLength(2);
    expect(out.failed_ad_indexes).toEqual([1]);
    expect(out.say_to_user).toMatch(/failed to draft/);
  });

  it("errors when every draft fails", async () => {
    artDirectAd.mockResolvedValue(null);
    const out = JSON.parse(await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES }));
    expect(out.error).toMatch(/Couldn't draft/);
  });

  it("errors with no ads and no revision", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(ctx()).execute({}));
    expect(out.error).toMatch(/No ads to draft/);
  });

  it("shows the art director the product photo when there is one", async () => {
    fetchProductGrounding.mockResolvedValue({
      image_url: "https://cdn/p.png", title: "Ellie Pad", description: "a pad",
    });
    await createProposeAdScenesTool(ctx()).execute({ ads: [ANGLES[0]], product_id: "p1" });
    expect(artDirectAd.mock.calls[0][0].productImageUrls).toEqual(["https://cdn/p.png"]);
    expect(artDirectAd.mock.calls[0][0].product).toEqual({ title: "Ellie Pad", description: "a pad" });
  });

  // ⚠️⚠️ THE RE-DRAFT LOOP. Observed live and it burned real credits.
  //
  // A tool result never survives into the next turn (toMessages drops it), so on the
  // turn the owner says "looks good" Blot has no memory of having drafted anything
  // and calls propose_ad_scenes again. artDirectAd runs at temperature 0.9, so the
  // pictures came back DIFFERENT every lap — the owner could never approve the shot
  // they had just read, and each lap cost N paid art-director calls.
  //
  // The prompt block gives Blot the memory back, but the guard has to be in the TOOL:
  // this repo already learned that a prompt-only fix doesn't hold.
  describe("a repeat call with drafts already on file", () => {
    const liveDrafts = () => ctx({
      conversation: {
        metadata: {
          approved_ad_scenes: {
            scenes: ANGLES.map((a) => ({
              ad_index: a.ad_index,
              scene: `a shot for ${a.angle_label}`,
              angle_label: a.angle_label,
              angle_hash: angleHash({
                label: a.angle_label, hook: a.hook, buyer_reason: a.buyer_reason,
              }),
              approved_at: null,
              source: "blot",
            })),
          },
        },
      },
    });

    it("spends NOTHING and re-draws nothing", async () => {
      await createProposeAdScenesTool(liveDrafts()).execute({ ads: ANGLES });
      expect(artDirectAd).not.toHaveBeenCalled();
      expect(persistApprovedScenes).not.toHaveBeenCalled();
    });

    it("returns the SAME shots the owner already read, unchanged", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(liveDrafts()).execute({ ads: ANGLES }));
      expect(out.already_drafted).toBe(true);
      expect(out.scenes.map((s) => s.scene)).toEqual([
        "a shot for Automation", "a shot for Guarantee", "a shot for Agency cost",
      ]);
    });

    it("routes Blot to confirm_ad_scenes instead of asking again", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(liveDrafts()).execute({ ads: ANGLES }));
      expect(out.say_to_user).toMatch(/confirm_ad_scenes/);
      expect(out.say_to_user).toMatch(/ALREADY drafted/);
      expect(out.awaiting).toBe("user_confirmation");
    });

    // The guard must not freeze a STALE shot in place. An angle rewrite changes what
    // the picture has to argue, so that ad genuinely needs re-drafting.
    it("still re-drafts when the angle itself was rewritten", async () => {
      const moved = [
        { ...ANGLES[0], hook: "a completely different promise" },
        ANGLES[1], ANGLES[2],
      ];
      await createProposeAdScenesTool(liveDrafts()).execute({ ads: moved });
      expect(artDirectAd).toHaveBeenCalledTimes(3);
    });

    it("still re-drafts an ad added to the set after the first pass", async () => {
      const plusOne = [...ANGLES, { ad_index: 3, angle_label: "Speed", hook: "live today", buyer_reason: "no time" }];
      await createProposeAdScenesTool(liveDrafts()).execute({ ads: plusOne });
      expect(artDirectAd).toHaveBeenCalledTimes(4);
    });

    it("points at build_campaign once the shots are already approved", async () => {
      const c = liveDrafts();
      for (const s of c.conversation.metadata.approved_ad_scenes.scenes) {
        s.approved_at = "2026-08-11T00:00:00Z";
      }
      const out = JSON.parse(await createProposeAdScenesTool(c).execute({ ads: ANGLES }));
      expect(out.say_to_user).toMatch(/build_campaign/);
      expect(out.awaiting).toBe("nothing");
      expect(artDirectAd).not.toHaveBeenCalled();
    });
  });

  it("names the advertiser even with no product photo", async () => {
    await createProposeAdScenesTool(ctx()).execute({ ads: [ANGLES[0]] });
    expect(artDirectAd.mock.calls[0][0].business.name).toBe("Blot");
    expect(artDirectAd.mock.calls[0][0].productImageUrls).toEqual([]);
  });
});

describe("confirm_ad_scenes", () => {
  const drafted = (over = {}) => ({
    ad_index: 0, scene: "a shot", angle_hash: "h", approved_at: null, source: "blot", ...over,
  });
  const withDrafts = (scenes) => ctx({
    conversation: { metadata: { approved_ad_scenes: { scenes } } },
  });

  it("stamps approval on the drafted shots", async () => {
    const out = JSON.parse(await createConfirmAdScenesTool(
      withDrafts([drafted(), drafted({ ad_index: 1 })]),
    ).execute({}));
    expect(out.approved_ad_indexes).toEqual([0, 1]);
    const saved = persistApprovedScenes.mock.calls[0][0].scenes;
    for (const s of saved) expect(s.approved_at).toBeTruthy();
  });

  it("approves only the ads named, leaving the rest outstanding", async () => {
    const conv = withDrafts([drafted(), drafted({ ad_index: 1 })]);
    const out = JSON.parse(await createConfirmAdScenesTool(conv).execute({ ad_indexes: [0] }));
    expect(out.approved_ad_indexes).toEqual([0]);
    expect(persistApprovedScenes.mock.calls[0][0].scenes.map((s) => s.ad_index)).toEqual([0]);
  });

  it("refuses when nothing has been drafted", async () => {
    const out = JSON.parse(await createConfirmAdScenesTool(ctx()).execute({}));
    expect(out.error).toMatch(/no drafted shots/i);
    expect(persistApprovedScenes).not.toHaveBeenCalled();
  });

  it("refuses to approve an ad that was never drafted", async () => {
    const out = JSON.parse(await createConfirmAdScenesTool(withDrafts([drafted()])).execute({
      ad_indexes: [4],
    }));
    expect(out.error).toMatch(/No drafted shot for ad\(s\) 4/);
    expect(persistApprovedScenes).not.toHaveBeenCalled();
  });

  // ⚠️ A FAILED WRITE IS NOT AN APPROVAL. Reporting success here would let the build
  // render from text the database never recorded anyone agreeing to.
  it("reports an error when the approval could not be saved", async () => {
    persistApprovedScenes.mockResolvedValue({ persisted: false, skipped: "write_failed" });
    const out = JSON.parse(await createConfirmAdScenesTool(withDrafts([drafted()])).execute({}));
    expect(out.error).toMatch(/Couldn't record the approval/);
    expect(out.approved_ad_indexes).toBeUndefined();
  });

  // ⚠️ THE APPROVAL THAT NEVER LANDED. mergeApprovedScenes compared only the scene
  // text and the angle hash, so stamping approval on unchanged text reported
  // "no_change", skipped the write, and left approved_at null — while this tool read
  // the stale state back and told Blot the ads were STILL unapproved. Blot then
  // re-drafted them. That was the loop, and it needed no model mistake at all.
  it("actually persists the stamp when the scene text is unchanged", async () => {
    const conv = withDrafts([drafted(), drafted({ ad_index: 1 })]);
    const out = JSON.parse(await createConfirmAdScenesTool(conv).execute({}));
    expect(out.error).toBeUndefined();
    expect(out.awaiting_approval).toBeUndefined();
    const after = conv.conversation.metadata.approved_ad_scenes.scenes;
    for (const s of after) expect(s.approved_at).toBeTruthy();
  });

  it("never reports approval the state does not show", async () => {
    // A persist that lands nothing, however it dresses up its return value.
    persistApprovedScenes.mockResolvedValue({ persisted: false, skipped: "no_change" });
    const out = JSON.parse(await createConfirmAdScenesTool(withDrafts([drafted()])).execute({}));
    expect(out.error).toMatch(/Couldn't record the approval/);
    expect(out.approved_ad_indexes).toBeUndefined();
    // And it must not send Blot back to re-draft what the user already read.
    expect(out.suggestion).toMatch(/Do NOT re-draft/);
  });

  it("clears Blot to build once nothing is outstanding", async () => {
    // persistApprovedScenes is mocked, so mirror what it would have written.
    const conv = withDrafts([drafted()]);
    persistApprovedScenes.mockImplementation(async ({ conversation, scenes }) => {
      conversation.metadata = {
        approved_ad_scenes: { scenes: scenes.map((s) => ({ ...s, approved_at: "2026-08-11T00:00:00Z" })) },
      };
      return { persisted: true, count: scenes.length };
    });
    const out = JSON.parse(await createConfirmAdScenesTool(conv).execute({}));
    expect(out.awaiting_approval).toBeUndefined();
    expect(out.say_to_user).toMatch(/may call build_campaign/);
  });
});
