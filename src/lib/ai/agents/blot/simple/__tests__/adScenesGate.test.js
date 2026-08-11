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
const { angleHash } = await import("@/lib/ads/creative/approvedScenes");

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
  persistApprovedScenes.mockResolvedValue({ persisted: true, count: 1 });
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
