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

const generateReplicationConcept = vi.fn();
vi.mock("@/lib/ai/agents/blot/creativePhase/generation/generateReplicationConcept", () => ({
  generateReplicationConcept: (...a) => generateReplicationConcept(...a),
}));

const fetchProductGrounding = vi.fn(async () => null);
const resolveBrandLogoUrl = vi.fn(async () => null);
vi.mock("@/lib/ads/creative/resolveBrandLogo", () => ({
  resolveBrandLogoUrl: (...a) => resolveBrandLogoUrl(...a),
}));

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

/** One ad of the agreed strategy. The scene tools read its angle, hook, reason and awareness. */
const strategyAd = (angle, hook, buyer_reason, over = {}) => ({
  angle,
  angle_strategy: "pain",
  buyer_reason,
  awareness: "problem_aware",
  hook,
  primary_text: `${hook}. More in the post.`,
  headline: angle,
  creative_source: "generate",
  asset_id: null,
  from_owner: false,
  ...over,
});

const STRATEGY_ADS = [
  strategyAd("Automation", "Ads that run themselves", "drowning in manual work"),
  strategyAd("Guarantee", "You can't lose money", "afraid spend is wasted", { awareness: "solution_aware" }),
  strategyAd("Agency cost", "Stop paying 3k a month", "agency is too expensive", { awareness: "product_aware" }),
];

/** The campaign_strategy record as strategyRecord.js stores it, agreed by default. */
const strategyRecord = ({ ads = STRATEGY_ADS, agreed = true, productId = "p1", ...strategy } = {}) => ({
  version: 2,
  product_id: productId,
  current: 1,
  versions: [{
    n: 1,
    at: "2026-09-01T00:00:00.000Z",
    strategy: { awareness: "problem_aware", offer: null, ads, ...strategy },
    math: null,
    warnings: [],
  }],
  agreed_at: agreed ? "2026-09-01T00:05:00.000Z" : null,
  agreed_version: agreed ? 1 : null,
});

/** The strategy with ad 0's hook swapped, for the picture-words cases. */
const withHook = (hook) => strategyRecord({
  ads: [strategyAd("Automation", hook, "drowning in manual work"), ...STRATEGY_ADS.slice(1)],
});

// The model passes only ad_index and what shapes the picture.
const ANGLES = STRATEGY_ADS.map((_, i) => ({ ad_index: i }));

const hashFor = (ad) => angleHash({ label: ad.angle, hook: ad.hook, buyer_reason: ad.buyer_reason });

/** A shot on file for ad i, drafted against the strategy as it stands. */
const storedScene = (i, over = {}) => ({
  ad_index: i,
  scene: `a shot for ${STRATEGY_ADS[i].angle}`,
  angle_label: STRATEGY_ADS[i].angle,
  angle_hash: hashFor(STRATEGY_ADS[i]),
  approved_at: null,
  source: "blot",
  ...over,
});

/** Tool context. The conversation always carries the agreed strategy unless told otherwise. */
const ctx = ({ strategy = strategyRecord(), ...over } = {}) => {
  const conversation = over.conversation || { metadata: {} };
  conversation.metadata = {
    active_product_id: "p1",
    campaign_strategy: strategy,
    ...(conversation.metadata || {}),
  };
  return {
    supabase: {},
    userId: "u1",
    conversationId: "c1",
    brandKit: { business_name: "Blot", industry: "Technology & SaaS", target_audience: "founders" },
    ...over,
    conversation,
  };
};

beforeEach(() => {
  vi.clearAllMocks();
  fetchProductGrounding.mockResolvedValue(null);
  resolveBrandLogoUrl.mockResolvedValue(null);
  persistApprovedScenes.mockImplementation(mirroringPersist);
  generateReplicationConcept.mockResolvedValue({
    scene: "the reference's split layout, bold claim left, Blot's chat panel right",
    visual_reasoning: "read the reference",
  });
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

  it("reads each ad's angle, hook, reason and awareness from the agreed strategy", async () => {
    await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES });
    const guarantee = artDirectAd.mock.calls.map(([a]) => a.angle).find((a) => a.label === "Guarantee");
    expect(guarantee).toEqual({
      label: "Guarantee",
      hook: "You can't lose money",
      buyer_reason: "afraid spend is wasted",
      awareness: "solution_aware",
    });
  });

  it("ignores angle text the model types, since position picks the strategy's ad", async () => {
    await createProposeAdScenesTool(ctx()).execute({
      ads: [{ ad_index: 0, angle_label: "Something else", hook: "A hook nobody agreed" }],
    });
    expect(artDirectAd.mock.calls[0][0].angle).toMatchObject({
      label: "Automation", hook: "Ads that run themselves",
    });
  });

  it("falls back to the set's awareness when an ad has none", async () => {
    const strategy = strategyRecord({
      awareness: "unaware",
      ads: [strategyAd("Automation", "Ads that run themselves", "drowning in manual work", { awareness: null })],
    });
    await createProposeAdScenesTool(ctx({ strategy })).execute({ ads: [{ ad_index: 0 }] });
    expect(artDirectAd.mock.calls[0][0].angle.awareness).toBe("unaware");
  });

  it("stamps the strategy's angle and its hash on the saved draft", async () => {
    await createProposeAdScenesTool(ctx()).execute({ ads: ANGLES });
    const saved = persistApprovedScenes.mock.calls[0][0].scenes;
    expect(saved[0].angle_label).toBe("Automation");
    expect(saved[0].angle_hash).toBe(hashFor(STRATEGY_ADS[0]));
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

  describe("only ads in the agreed strategy that need a picture", () => {
    const expectNothingSpent = () => {
      expect(artDirectAd).not.toHaveBeenCalled();
      expect(generateReplicationConcept).not.toHaveBeenCalled();
      expect(persistApprovedScenes).not.toHaveBeenCalled();
    };

    it("refuses when there is no strategy", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(ctx({ strategy: null })).execute({ ads: ANGLES }));
      expect(out.error).toMatch(/no agreed strategy/i);
      expect(out.suggestion).toMatch(/go on the strategy/i);
      expectNothingSpent();
    });

    it("refuses a strategy the owner has not agreed yet", async () => {
      const tool = createProposeAdScenesTool(ctx({ strategy: strategyRecord({ agreed: false }) }));
      const out = JSON.parse(await tool.execute({ ads: ANGLES }));
      expect(out.error).toMatch(/no agreed strategy/i);
      expectNothingSpent();
    });

    it("refuses a strategy agreed for a different product", async () => {
      const tool = createProposeAdScenesTool(ctx({ strategy: strategyRecord({ productId: "p2" }) }));
      const out = JSON.parse(await tool.execute({ ads: ANGLES }));
      expect(out.error).toMatch(/no agreed strategy/i);
      expectNothingSpent();
    });

    it("takes the active product from the mention scope, and grounds on it", async () => {
      const tool = createProposeAdScenesTool(ctx({
        strategy: strategyRecord({ productId: "p2" }),
        mentionScope: { activeProductId: "p2" },
      }));
      const out = JSON.parse(await tool.execute({ ads: [ANGLES[0]] }));
      expect(out.scenes).toHaveLength(1);
      expect(fetchProductGrounding).toHaveBeenCalledWith({}, "u1", "p2");
    });

    it("refuses an ad_index the strategy does not have", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(ctx()).execute({
        ads: [ANGLES[0], { ad_index: 5 }],
      }));
      expect(out.error).toMatch(/agreed strategy/i);
      expect(out.not_in_strategy).toEqual([5]);
      expect(out.ad_indexes_needing_a_picture).toEqual([0, 1, 2]);
      expectNothingSpent();
    });

    describe("an ad that runs the owner's own finished ad", () => {
      const withOwnAd = (over = {}) => ctx({
        strategy: strategyRecord({
          ads: [
            ...STRATEGY_ADS.slice(0, 2),
            strategyAd("Real results", "Our own ad", "trusts a real customer", {
              creative_source: "owner_asset", asset_id: "asset-own-1",
            }),
          ],
        }),
        ...over,
      });

      it("refuses to draft a picture for it and names the ads that need one", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(withOwnAd()).execute({ ads: ANGLES }));
        expect(out.runs_the_users_own_ad).toEqual([2]);
        expect(out.ad_indexes_needing_a_picture).toEqual([0, 1]);
        expectNothingSpent();
      });

      it("refuses a revise of it too", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(withOwnAd()).execute({
          revise: { ad_index: 2, user_change: "make it brighter" },
        }));
        expect(out.runs_the_users_own_ad).toEqual([2]);
        expectNothingSpent();
      });

      it("does not count their finished ad as a dropped reference", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(withOwnAd({
          sharedImages: [{ asset_id: "asset-own-1", url: "https://cdn/own.png", ad_ready: true }],
        })).execute({ ads: [ANGLES[0], ANGLES[1]] }));
        expect(out.error).toBeUndefined();
        expect(out.scenes).toHaveLength(2);
      });
    });

    it("sets the strategy's offer as the fine print on the claim-alone shot", async () => {
      const strategy = strategyRecord({
        offer: { type: "discount_percent", description: "30% off", applies_to_ad_index: null },
      });
      await createProposeAdScenesTool(ctx({ strategy })).execute({
        ads: [{ ad_index: 0, register: "big type on brand colour" }],
      });
      expect(artDirectAd.mock.calls[0][0].reassurance).toBe("30% off");
    });

    it("keeps an offer scoped to another ad off this one", async () => {
      const strategy = strategyRecord({
        offer: { type: "discount_percent", description: "30% off", applies_to_ad_index: 1 },
      });
      await createProposeAdScenesTool(ctx({ strategy })).execute({
        ads: [{ ad_index: 0, register: "big type on brand colour" }],
      });
      expect(artDirectAd.mock.calls[0][0].reassurance).toBeNull();
    });
  });

  describe("revising one ad", () => {
    const withDrafts = () => ctx({
      conversation: {
        metadata: { approved_ad_scenes: { scenes: ANGLES.map((a) => storedScene(a.ad_index)) } },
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

    it("takes the angle from the strategy when the caller doesn't resend the set", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withDrafts()).execute({
        revise: { ad_index: 2, user_change: "make it a split screen" },
      }));
      expect(out.scenes[0].ad_index).toBe(2);
      expect(out.scenes[0].angle_label).toBe("Agency cost");
      expect(artDirectAd).toHaveBeenCalledTimes(1);
      expect(artDirectAd.mock.calls[0][0].angle).toMatchObject({
        label: "Agency cost", hook: "Stop paying 3k a month", awareness: "product_aware",
      });
    });

    it("errors when asked to revise an ad that was never drafted", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(ctx()).execute({
        revise: { ad_index: 1, user_change: "x" },
      }));
      expect(out.error).toMatch(/No ad 1 to revise/);
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    /**
     * ⚠️ A REVISION IS SPENT ONCE IT IS DRAWN. Observed live: owner asked for a fresh take,
     * the tool redrew, owner said "Approved. Generate it." — and the model called revise a
     * SECOND time (another full art-direction run) instead of confirm_ad_scenes, then had
     * nothing to say and ended the turn with no reply at all. The owner saw silence and the
     * shot stayed unapproved. Tool results don't survive a turn, so the model cannot see
     * that its own revision already ran; `user_change` doesn't help because the model just
     * forwards whatever the owner last said, approval included.
     */
    describe("a revision that has already been drawn and is awaiting a yes", () => {
      const redrawnAwaitingYes = () => ctx({
        conversation: {
          metadata: {
            approved_ad_scenes: {
              scenes: [{
                ad_index: 1,
                scene: "the re-drafted shot",
                angle_label: "Guarantee",
                angle_hash: "h",
                approved_at: null,
                source: "user_edited",
              }],
            },
          },
        },
      });

      it("does NOT redraw, and does not pay the art director twice", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(redrawnAwaitingYes()).execute({
          revise: { ad_index: 1, user_change: "Approved. Generate it." },
        }));
        expect(artDirectAd).not.toHaveBeenCalled();
        expect(out.already_drafted).toBe(true);
        expect(out.scenes[0].scene).toBe("the re-drafted shot");
      });

      it("returns something to say, so the turn can never end silently", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(redrawnAwaitingYes()).execute({
          revise: { ad_index: 1, user_change: "go" },
        }));
        expect(out.awaiting).toBe("user_confirmation");
        expect(out.say_to_user).toMatch(/confirm_ad_scenes NOW/);
      });

      it("still allows a genuine second round of feedback via `again`", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(redrawnAwaitingYes()).execute({
          revise: { ad_index: 1, user_change: "warmer light this time", again: true },
        }));
        expect(artDirectAd).toHaveBeenCalledTimes(1);
        expect(artDirectAd.mock.calls[0][0].userScene).toBe("warmer light this time");
        expect(out.already_drafted).toBeUndefined();
      });

      // The first revision must still go through — the guard is about the SECOND one.
      it("leaves a first revision of a Blot-written shot alone", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(withDrafts()).execute({
          revise: { ad_index: 1, user_change: "make it a split screen" },
        }));
        expect(artDirectAd).toHaveBeenCalledTimes(1);
        expect(out.already_drafted).toBeUndefined();
      });

      // An APPROVED revision is a finished decision; a later change is a fresh round.
      it("leaves an approved revision revisable without `again`", async () => {
        const approved = () => ctx({
          conversation: {
            metadata: {
              approved_ad_scenes: {
                scenes: [{
                  ad_index: 1,
                  scene: "the approved shot",
                  angle_label: "Guarantee",
                  angle_hash: "h",
                  approved_at: "2026-08-11T10:00:00.000Z",
                  source: "user_edited",
                }],
              },
            },
          },
        });
        const out = JSON.parse(await createProposeAdScenesTool(approved()).execute({
          revise: { ad_index: 1, user_change: "actually make it warmer" },
        }));
        expect(artDirectAd).toHaveBeenCalledTimes(1);
        expect(out.already_drafted).toBeUndefined();
      });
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
    await createProposeAdScenesTool(ctx()).execute({ ads: [ANGLES[0]] });
    expect(fetchProductGrounding).toHaveBeenCalledWith({}, "u1", "p1");
    expect(artDirectAd.mock.calls[0][0].productImageUrls).toEqual(["https://cdn/p.png"]);
    expect(artDirectAd.mock.calls[0][0].product)
      .toEqual({ title: "Ellie Pad", description: "a pad", price: null });
  });

  // ⚠️ THE PRICE HAS TO REACH THE ART DIRECTOR OR IT COUNTS AS INVENTED. A live Blot
  // ad shipped reading "/ month" with no number: the art director wrote "$59 / month"
  // from what it knew of the business, the invented-figure check compared that against
  // the facts it had been handed, found no $59 among them, and stripped it. The price
  // was in the products row the whole time. Hand it over and it is legitimate.
  it("hands the real price over as a figure the picture is allowed to show", async () => {
    fetchProductGrounding.mockResolvedValue({
      image_url: null, title: "Blot Pro", description: "ads on autopilot", price: "$59",
    });
    await createProposeAdScenesTool(ctx()).execute({ ads: [ANGLES[0]] });
    expect(artDirectAd.mock.calls[0][0].product.price).toBe("$59");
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
    const liveDrafts = (over = {}) => ctx({
      conversation: {
        metadata: { approved_ad_scenes: { scenes: ANGLES.map((a) => storedScene(a.ad_index)) } },
      },
      ...over,
    });

    it("spends NOTHING and re-draws nothing", async () => {
      await createProposeAdScenesTool(liveDrafts()).execute({ ads: ANGLES });
      expect(artDirectAd).not.toHaveBeenCalled();
      expect(persistApprovedScenes).not.toHaveBeenCalled();
    });

    it("reports the shots on file without re-drawing any of them", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(liveDrafts()).execute({ ads: ANGLES }));
      expect(out.already_drafted).toBe(true);
      expect(out.drafted_ads.map((s) => s.ad_index)).toEqual([0, 1, 2]);
    });

    // ⚠️ THE SCENE TEXT IS WITHHELD ON PURPOSE — this is the anti-repetition fix.
    // The handback used to return every shot's full description while its own
    // say_to_user said "Do NOT describe them to the user again". Handed the
    // descriptions, the model described them: the owner read the same set of shots
    // twice and was asked to approve the same thing twice. With nothing describable
    // in hand, the only moves left are confirm or revise.
    it("withholds the scene text so there is nothing to read back to the owner", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(liveDrafts()).execute({ ads: ANGLES }));
      expect(out.drafted_ads.every((s) => s.scene === undefined)).toBe(true);
      expect(JSON.stringify(out)).not.toContain("a shot for Automation");
    });

    it("still says which are already approved, which is a decision not a description", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(liveDrafts()).execute({ ads: ANGLES }));
      expect(out.drafted_ads.every((s) => typeof s.approved === "boolean")).toBe(true);
    });

    it("routes Blot to confirm_ad_scenes instead of asking again", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(liveDrafts()).execute({ ads: ANGLES }));
      expect(out.say_to_user).toMatch(/confirm_ad_scenes/);
      expect(out.say_to_user).toMatch(/ALREADY drafted/);
      expect(out.awaiting).toBe("user_confirmation");
    });

    // The angle comes from the strategy, so text the model retypes cannot move it.
    it("does not redraw when the model retypes an angle differently", async () => {
      const reworded = [
        { ...ANGLES[0], angle_label: "Automation", hook: "Ads that run themselves, hands off" },
        ANGLES[1], ANGLES[2],
      ];
      await createProposeAdScenesTool(liveDrafts()).execute({ ads: reworded });
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    it("redraws only the ad whose angle the agreed strategy has changed since", async () => {
      const strategy = strategyRecord({
        ads: [
          STRATEGY_ADS[0],
          strategyAd("Guarantee", "Earn it back or it's free", "afraid spend is wasted"),
          STRATEGY_ADS[2],
        ],
      });
      const out = JSON.parse(await createProposeAdScenesTool(liveDrafts({ strategy })).execute({ ads: ANGLES }));
      expect(artDirectAd).toHaveBeenCalledTimes(1);
      expect(artDirectAd.mock.calls[0][0].angle.hook).toBe("Earn it back or it's free");
      expect(out.scenes.map((s) => s.ad_index)).toEqual([1]);
    });

    it("leaves a shot with no angle hash on file alone", async () => {
      const c = liveDrafts({ strategy: withHook("A different hook") });
      for (const s of c.conversation.metadata.approved_ad_scenes.scenes) s.angle_hash = null;
      await createProposeAdScenesTool(c).execute({ ads: ANGLES });
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    it("still re-drafts an ad added to the set after the first pass", async () => {
      const strategy = strategyRecord({
        ads: [...STRATEGY_ADS, strategyAd("Speed", "live today", "no time")],
      });
      await createProposeAdScenesTool(liveDrafts({ strategy })).execute({ ads: [...ANGLES, { ad_index: 3 }] });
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

  // ⚠️⚠️ THE REFERENCE THE OWNER PICKED OUT BY HAND. Dogfooded 2026-08-11: they shared
  // an ad, said "reference this but update it for Blot", Blot agreed in chat — and the
  // drafted shot for that ad had nothing to do with the image. This tool read only
  // brandKit, so the one thing they explicitly asked to copy was the one thing it
  // could not see. An invented scene presented as the copy is the whole bug.
  describe("an ad that copies an image the user shared", () => {
    // Mirrors what resolveGatherImageVision actually puts on context.sharedImages:
    // `ad_ready` is the finished-ad flag the prompt and the guard both read (the
    // fixture used to say `kind: "ad"`, which nothing in the pipeline reads).
    const withShared = (over = {}) => ctx({
      sharedImages: [{
        asset_id: "asset-ref-1",
        url: "https://cdn/automation.png",
        ad_ready: true,
        image_kind: "finished_ad",
        depicts: "Blot automation ad, split layout with chat UI",
      }],
      ...over,
    });

    /**
     * ⚠️⚠️ "COPY THIS, BUT CHANGE X" — THE COMMONEST ASK, AND IT WAS UNSAYABLE.
     *
     * The exact branch returned a fixed template and skipped the art director, so
     * nothing an owner said about the picture could reach an exact replication.
     * Dogfooded 2026-08-17 on the real brief "copy this for blot #Automation.png
     * Update the image from coffee to a product business": the layout came back
     * perfect and the coffee cup untouched, because those words reached neither the
     * scene nor the render.
     *
     * Against the REAL tool, because the value of this fix is entirely in the
     * wiring — the sibling unit test can only prove a copy of the rule.
     */
    it("carries the owner's change into an exact copy, keeping the layout lock", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{
          ...ANGLES[0],
          reference: { asset_id: "asset-ref-1", fidelity: "exact" },
          user_direction: "update the image from coffee to a product business",
        }],
      }));
      const scene = out.scenes[0].scene;
      expect(scene).toMatch(/exact layout, composition, and crop/i);
      expect(scene).toContain("update the image from coffee to a product business");
      expect(scene).toMatch(/Keep everything else/i);
      // Still a replication — the reference stays bound and the art director is skipped.
      expect(out.scenes[0].fidelity).toBe("exact");
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    /**
     * ⚠️ LIVE 2026-08-19. The owner asked for the headline "Meta ads that run itself" on
     * a replicated ad, Blot read it back, the scene prose recorded it — and the stored
     * shot had `on_image_text: null`, because the two replication returns were hand-built
     * and never carried the field the art-director return did. `pictureWordsForBox` found
     * nothing, generateOneCreative fell through to copy written afterwards, and the ad
     * shipped saying "Full Meta campaigns, one AI chat".
     */
    it("carries the agreed picture words on an exact copy", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared({
        strategy: withHook("Meta ads that run itself"),
      })).execute({
        ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1", fidelity: "exact" } }],
      }));
      expect(out.scenes[0].words_on_the_picture).toBe("Meta ads that run itself");
    });

    it("carries them on an inspired restaging too", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared({
        strategy: withHook("Meta ads that run itself"),
      })).execute({
        ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1", fidelity: "inspired" } }],
      }));
      expect(out.scenes[0].words_on_the_picture).toBe("Meta ads that run itself");
    });

    describe("an ad the strategy builds on their image", () => {
      const onTheirImage = (over = {}) => withShared({
        strategy: strategyRecord({
          ads: [
            STRATEGY_ADS[0],
            strategyAd("Guarantee", "You can't lose money", "afraid spend is wasted", {
              creative_source: "owner_reference", asset_id: "asset-ref-1",
            }),
          ],
        }),
        ...over,
      });

      it("copies that image, inspired, when the call names no reference", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(onTheirImage()).execute({
          ads: [ANGLES[0], ANGLES[1]],
        }));
        expect(out.error).toBeUndefined();
        expect(generateReplicationConcept).toHaveBeenCalledTimes(1);
        expect(generateReplicationConcept.mock.calls[0][0].referenceAdUrl).toBe("https://cdn/automation.png");
        const saved = persistApprovedScenes.mock.calls[0][0].scenes.find((s) => s.ad_index === 1);
        expect(saved.reference_asset_id).toBe("asset-ref-1");
        expect(saved.fidelity).toBe("inspired");
      });

      it("lets a reference named in the call win", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(onTheirImage()).execute({
          ads: [{ ad_index: 1, reference: { asset_id: "asset-ref-1", fidelity: "exact" } }],
        }));
        expect(out.scenes[0].fidelity).toBe("exact");
        expect(generateReplicationConcept).not.toHaveBeenCalled();
      });

      it("does not flag the image as dropped while its ad waits for another call", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(onTheirImage()).execute({
          ads: [ANGLES[0]],
        }));
        expect(out.error).toBeUndefined();
        expect(out.scenes).toHaveLength(1);
      });
    });

    it("keeps the owner's own line over a replication's freshly written one", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{
          ...ANGLES[0],
          owner_words: "Still losing money on Meta ads?",
          on_image_text: "Stop wasting your Meta budget",
          reference: { asset_id: "asset-ref-1", fidelity: "exact" },
        }],
      }));
      expect(out.scenes[0].words_on_the_picture).toBe("Still losing money on Meta ads?");
      expect(out.scenes[0].these_words_are_the_users_own).toBe(true);
    });

    it("leaves the bare copy instruction alone when they asked for no change", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1", fidelity: "exact" } }],
      }));
      expect(out.scenes[0].scene).not.toMatch(/Keep everything else/i);
    });

    it("drafts that shot by READING the image, not by inventing one", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [ANGLES[0], { ...ANGLES[1], reference: { asset_id: "asset-ref-1", fidelity: "inspired" } }],
      }));
      expect(generateReplicationConcept).toHaveBeenCalledTimes(1);
      expect(generateReplicationConcept.mock.calls[0][0].referenceAdUrl).toBe("https://cdn/automation.png");
      expect(out.scenes[1].scene).toMatch(/split layout/);
      // The ad that wasn't marked is still art-directed normally.
      expect(artDirectAd).toHaveBeenCalledTimes(1);
    });

    it("tells the user which ad copies their image, and how faithfully", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1", fidelity: "exact" } }],
      }));
      expect(out.scenes[0].copies_the_users_shared_image).toBe(true);
      expect(out.scenes[0].fidelity).toBe("exact");
      expect(out.say_to_user).toMatch(/Ad 1 copies the image the user shared/);
    });

    // ⚠️ EXACT IS NOT WRITTEN UP. The build skips the art director on exact
    // replication deliberately: re-describing a layout and re-rendering it cannot
    // return the original, and that re-description IS the drift. Writing a scene here
    // would reintroduce it and hand the owner prose that doesn't govern the render.
    it("does not art-direct an EXACT copy at all — it states the intent", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1", fidelity: "exact" } }],
      }));
      expect(generateReplicationConcept).not.toHaveBeenCalled();
      expect(artDirectAd).not.toHaveBeenCalled();
      expect(out.scenes[0].scene).toMatch(/exact layout/i);
      expect(out.scenes[0].scene).toMatch(/Blot/);
    });

    // The model cannot see asset ids it never received. Making it name one is how the
    // reference got dropped; with a single shared image the intent is already clear.
    it("resolves the lone shared image when no asset_id is given", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{ ...ANGLES[0], reference: {} }],
      }));
      expect(generateReplicationConcept).toHaveBeenCalledTimes(1);
      expect(out.scenes[0].copies_the_users_shared_image).toBe(true);
    });

    it("keeps the reference on the saved draft so the build can honour it", async () => {
      await createProposeAdScenesTool(withShared()).execute({
        ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1" } }],
      });
      const saved = persistApprovedScenes.mock.calls[0][0].scenes[0];
      expect(saved.reference_asset_id).toBe("asset-ref-1");
      expect(saved.fidelity).toBe("inspired");
    });

    // ⚠️ A FAILED READ MUST NOT INVENT, AND MUST NOT KILL THE AD. Dogfooded: the read
    // failed and this returned draft_failed, which reached the owner as "the scene
    // draft hit a snag" on the one ad they had hand-picked a reference for — the worst
    // ad in the set to lose. It still must never invent a shot and call it the copy.
    describe("when the read of their image fails", () => {
      beforeEach(() => generateReplicationConcept.mockResolvedValue(null));

      it("keeps the ad, on a truthful general description", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
          ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1" } }],
        }));
        expect(out.error).toBeUndefined();
        expect(out.scenes).toHaveLength(1);
        // ⚠️ TRUTHFUL *AND* THE RIGHT INTENT. This asserted "restaged ... same framing",
        // which is a replication — the one thing `inspired` must not promise. A live run
        // on 2026-08-17 took that fallback and returned the reference's exact layout to
        // an owner who had explicitly asked for a new one. Only `exact` keeps framing.
        expect(out.scenes[0].scene).toMatch(/new scene for Blot/i);
        expect(out.scenes[0].scene).not.toMatch(/same framing/i);
      });

      it("never invents a scene and passes it off as the copy", async () => {
        await createProposeAdScenesTool(withShared()).execute({
          ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1" } }],
        });
        expect(artDirectAd).not.toHaveBeenCalled();
      });

      it("says the read was thin instead of hiding it", async () => {
        const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
          ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1" } }],
        }));
        expect(out.scenes[0].reference_read_failed).toBe(true);
        expect(out.say_to_user).toMatch(/didn't come through/);
        expect(out.say_to_user).toMatch(/still builds FROM their image/);
      });
    });

    // Was: "art-directs normally when nothing was shared to copy" — it asserted that a
    // reference id matching no shared image is silently ignored and the ad drafted from
    // scratch. That IS the dropped-reference failure: the model names an image, the tool
    // shrugs, and the user is told their ad was copied. Naming an id that does not exist
    // is now a refusal, not a no-op.
    it("refuses a reference id that matches no shared image", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(ctx()).execute({
        ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1" } }],
      }));
      expect(out.error).toMatch(/not bound to the ad/i);
      expect(out.ids_that_match_no_shared_image).toEqual([
        { ad_index: ANGLES[0].ad_index, asset_id: "asset-ref-1" },
      ]);
      expect(out.scenes).toBeUndefined();
      // Refused before any art direction is paid for.
      expect(generateReplicationConcept).not.toHaveBeenCalled();
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    it("refuses when a shared finished ad is left unclaimed", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{ ...ANGLES[0] }],
      }));
      expect(out.error).toMatch(/not bound to the ad/i);
      expect(out.finished_ads_no_one_is_copying).toEqual([
        expect.objectContaining({ asset_id: "asset-ref-1" }),
      ]);
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    it("lets an unclaimed shared ad through once the owner is quoted excusing it", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{ ...ANGLES[0] }],
        images_not_being_copied: [
          { asset_id: "asset-ref-1", owner_said: "that's just our old one, ignore it" },
        ],
      }));
      expect(out.error).toBeUndefined();
      expect(out.scenes).toHaveLength(1);
    });

    // ⚠️ A GUARD WITH A FREE OPT-OUT IS A MUTE BUTTON. Listing the id cost the
    // model nothing, so the cheapest way past the check was to excuse the very
    // image it was supposed to bind. Quoting the owner is the same toll
    // generate_ad's owner_said charges, and it has to actually be paid.
    it("still refuses when the excuse carries no quote", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{ ...ANGLES[0] }],
        images_not_being_copied: [{ asset_id: "asset-ref-1", owner_said: "   " }],
      }));
      expect(out.error).toMatch(/not bound to the ad/i);
      expect(out.finished_ads_no_one_is_copying).toEqual([
        expect.objectContaining({ asset_id: "asset-ref-1" }),
      ]);
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    /**
     * ⚠️ THE DEADLOCK THE QUOTE GATE CREATED, live 2026-08-18.
     *
     * The gate refuses while a shared finished ad is unaccounted for, and its own
     * fix text says "ASK them". The owner then answers the way people answer a
     * yes/no question — "yes" — which is 3 characters and can never clear an 8+
     * character literal-substring check. Blot quoted its own paraphrase instead,
     * the gate refused again, and the same question went out three times in four
     * minutes. Not one shot was drafted and the campaign was never built.
     */
    it("takes a plain yes to the question it just told the model to ask", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared({
        history: [
          { role: "assistant", content: "Should I ignore the Lumi AI graphic for this campaign?" },
          { role: "user", content: "yes" },
        ],
      })).execute({
        ads: [{ ...ANGLES[0] }],
        images_not_being_copied: [{ asset_id: "asset-ref-1", owner_said: "ignore the Lumi AI one" }],
      }));
      expect(out.error).toBeUndefined();
      expect(out.scenes).toHaveLength(1);
    });

    it("records the yes, so the same image is never put to the owner again", async () => {
      const conversation = { metadata: {} };
      const supabase = {
        from: () => ({
          select: () => ({ eq: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { metadata: conversation.metadata }, error: null }) }) }) }),
          update: (patch) => { conversation.metadata = patch.metadata; return { eq: () => ({ eq: () => ({ error: null }) }) }; },
        }),
      };
      await createProposeAdScenesTool(withShared({
        supabase,
        conversation,
        history: [
          { role: "assistant", content: "Should I ignore the Lumi AI graphic?" },
          { role: "user", content: "yes" },
        ],
      })).execute({
        ads: [{ ...ANGLES[0] }],
        images_not_being_copied: [{ asset_id: "asset-ref-1", owner_said: "ignore it" }],
      });
      expect(conversation.metadata.excused_shared_images.asset_ids).toEqual(["asset-ref-1"]);

      // A later turn: the owner is talking about something else and the model is
      // no longer excusing anything. Carrying ONLY the recorded decision forward
      // (no drafted scenes, so nothing else can explain a pass), the gate stays
      // open — the question is settled and is not put to them a second time.
      const laterTurn = { metadata: { excused_shared_images: conversation.metadata.excused_shared_images } };
      const out = JSON.parse(await createProposeAdScenesTool(withShared({
        supabase,
        conversation: laterTurn,
        history: [{ role: "user", content: "what do the shots look like" }],
      })).execute({ ads: [{ ...ANGLES[0] }] }));
      expect(out.error).toBeUndefined();
      expect(out.scenes).toHaveLength(1);
    });

    it("still refuses a paraphrase when the owner did NOT just answer a question", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared({
        history: [
          { role: "user", content: "make me three ads for the automation angle" },
          { role: "assistant", content: "Drafting them now." },
        ],
      })).execute({
        ads: [{ ...ANGLES[0] }],
        images_not_being_copied: [{ asset_id: "asset-ref-1", owner_said: "ignore the Lumi AI one" }],
      }));
      expect(out.error).toMatch(/not bound to the ad/i);
      expect(out.quotes_the_user_never_said).toEqual([
        { asset_id: "asset-ref-1", quoted: "ignore the Lumi AI one" },
      ]);
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    it("does not read a qualified answer as blanket consent", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared({
        history: [
          { role: "assistant", content: "Should I ignore the Lumi AI graphic?" },
          { role: "user", content: "yes, but keep the coffee one for ad 2 and use the other for ad 1" },
        ],
      })).execute({
        ads: [{ ...ANGLES[0] }],
        images_not_being_copied: [{ asset_id: "asset-ref-1", owner_said: "drop it entirely" }],
      }));
      expect(out.error).toMatch(/not bound to the ad/i);
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    it("tells the model to ask rather than excuse an image the owner never mentioned", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{ ...ANGLES[0] }],
      }));
      expect(out.fix_dropped).toMatch(/owner_said/);
      expect(out.fix_dropped).toMatch(/ask them which ad it belongs to/i);
    });

    it("passes a revision that still carries its reference", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withShared()).execute({
        ads: [{ ...ANGLES[0], reference: { asset_id: "asset-ref-1" } }],
        revise: { ad_index: ANGLES[0].ad_index, user_change: "make it warmer" },
      }));
      expect(out.error).toBeUndefined();
    });

    // ⚠️ THE HOLE THAT SHIPPED THE WRONG AD (live 2026-08-14). The guard was
    // wrapped in `if (!revise)`, so the single most likely moment for a reference
    // to arrive — the owner reads the drafts and THEN says "for ad 2, use this one
    // instead" — was the one call it did not check.
    it("catches a reference dropped on a REVISE, which used to skip the check", async () => {
      // Ad 0 was drafted first, before the second image was shared — exactly the
      // live shape. The revise then arrives for ad 1 carrying no reference.
      const drafted = withShared({
        conversation: {
          metadata: { approved_ad_scenes: { scenes: ANGLES.map((a) => storedScene(a.ad_index)) } },
        },
      });
      const out = JSON.parse(await createProposeAdScenesTool(drafted).execute({
        revise: { ad_index: 1, user_change: "make it simpler, like this ad" },
      }));
      expect(out.error).toMatch(/not bound to the ad/i);
      expect(out.finished_ads_no_one_is_copying).toEqual([
        expect.objectContaining({ asset_id: "asset-ref-1" }),
      ]);
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    // ⚠️ THE OPT-OUT WAS A RUBBER STAMP. Dogfooded 2026-08-14: the guard fired
    // correctly, and the model excused the image anyway with a sentence the owner
    // never said, then told them the screenshot "doesn't have a saved asset ID" —
    // false, and the id was printed in the refusal it had just read. A quote is
    // only evidence if it is checked against what the user actually typed.
    const withHistory = (msgs) => withShared({
      history: msgs.map((content) => ({ role: "user", content })),
    });

    it("refuses an excuse quoting words the user never said", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(
        withHistory(["reference this ad here for the meta ads angle"]),
      ).execute({
        ads: [{ ...ANGLES[0] }],
        images_not_being_copied: [
          { asset_id: "asset-ref-1", owner_said: "that's just our old one, ignore it" },
        ],
      }));
      expect(out.error).toMatch(/not bound to the ad/i);
      expect(out.quotes_the_user_never_said).toEqual([
        expect.objectContaining({ asset_id: "asset-ref-1" }),
      ]);
      // And it is told not to invent a technical reason for the owner.
      expect(out.fix_unverified_quotes).toMatch(/has no asset id/i);
      expect(artDirectAd).not.toHaveBeenCalled();
    });

    it("accepts an excuse that quotes the user verbatim", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(
        withHistory(["here's our old one too, ignore that for now"]),
      ).execute({
        ads: [{ ...ANGLES[0] }],
        images_not_being_copied: [
          { asset_id: "asset-ref-1", owner_said: "ignore that for now" },
        ],
      }));
      expect(out.error).toBeUndefined();
      expect(out.scenes).toHaveLength(1);
    });

    it("matches a quote across punctuation and casing differences", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(
        withHistory(["That's our OLD one -- ignore it."]),
      ).execute({
        ads: [{ ...ANGLES[0] }],
        images_not_being_copied: [
          { asset_id: "asset-ref-1", owner_said: "that's our old one, ignore it" },
        ],
      }));
      expect(out.error).toBeUndefined();
    });
  });

  it("names the advertiser even with no product photo", async () => {
    await createProposeAdScenesTool(ctx()).execute({ ads: [ANGLES[0]] });
    expect(artDirectAd.mock.calls[0][0].business.name).toBe("Blot");
    expect(artDirectAd.mock.calls[0][0].productImageUrls).toEqual([]);
  });
});

/**
 * ⚠️ THE OWNER'S OWN AD COPY, LIVE 2026-08-19. The brief said the second angle was
 * "still losing money on Meta ads? let blot anlayze your campaign for free". Blot
 * read it back verbatim twice, the owner approved it, and the drafted shot then
 * said "Stop wasting your Meta budget" — a line they never wrote, missing the free
 * analysis that was the hook. 31 characters into a 60-character slot: nothing
 * forced the change, nothing had asked whether they had already written the line.
 */
describe("propose_ad_scenes — whose words go on the picture", () => {
  const BRIEF = "second angle is testing - still losing money on Meta ads? let blot "
    + "anlayze your campaign for free.";
  const withBrief = (over = {}) => ctx({
    history: [{ role: "user", content: BRIEF }],
    ...over,
  });

  it("sets the owner's line and ignores the one Blot wrote", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(withBrief()).execute({
      ads: [{
        ...ANGLES[0],
        owner_words: "Still losing money on Meta ads?",
        on_image_text: "Stop wasting your Meta budget",
      }],
    }));
    expect(out.error).toBeUndefined();
    expect(out.scenes[0].words_on_the_picture).toBe("Still losing money on Meta ads?");
    expect(out.scenes[0].these_words_are_the_users_own).toBe(true);
    // The art director is told to set THEIR words, not Blot's.
    expect(artDirectAd.mock.calls[0][0].headline).toBe("Still losing money on Meta ads?");
  });

  it("lets Blot's own line stand when it carries the hook the owner read", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(withBrief()).execute({
      ads: [{ ...ANGLES[0], on_image_text: "Automation: ads that run themselves." }],
    }));
    expect(out.error).toBeUndefined();
    // Saying MORE than the hook is a picture agreeing with its copy, not a swap.
    expect(out.scenes[0].words_on_the_picture).toBe("Automation: ads that run themselves.");
    expect(out.scenes[0].these_words_are_the_users_own).toBeUndefined();
  });

  // ⚠️ LIVE 2026-08-19, conversation 848acaa0. Blot named three headlines, the owner
  // agreed, and propose_ad_scenes then ran for the FIRST time 41 seconds later and
  // wrote its own. Only ONE line survived the trip — the one the owner had typed
  // themselves. Blot's own agreed line had nothing carrying it.
  it("keeps the hook the owner read over a line written after they agreed", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(withBrief()).execute({
      ads: [{ ...ANGLES[0], on_image_text: "Meta campaigns in 60 seconds" }],
    }));
    expect(out.error).toBeUndefined();
    expect(out.scenes[0].words_on_the_picture).toBe("Ads that run themselves");
    expect(out.scenes[0].these_words_are_the_users_own).toBeUndefined();
  });

  it("writes its own line when the strategy ad has no hook", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(withBrief({ strategy: withHook("") })).execute({
      ads: [{ ...ANGLES[0], on_image_text: "Meta campaigns in 60 seconds" }],
    }));
    expect(out.error).toBeUndefined();
    expect(out.scenes[0].words_on_the_picture).toBe("Meta campaigns in 60 seconds");
  });

  // The real 848acaa0 line: 98 characters. It is the whole argument of that ad, and
  // there is no slot for it to fail to fit — it goes on the picture as agreed.
  it("sets a long agreed line rather than a shorter rewrite of it", async () => {
    const long =
      "Run your ads through Blot for 3 months. If you don't earn back your subscription fee, we refund it.";
    const out = JSON.parse(await createProposeAdScenesTool(withBrief({ strategy: withHook(long) })).execute({
      ads: [{ ...ANGLES[0], on_image_text: "Don't earn back your sub fee? We refund it." }],
    }));
    expect(out.error).toBeUndefined();
    expect(out.scenes[0].words_on_the_picture).toBe(long);
  });

  it("refuses a paraphrase passed off as the owner's words", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(withBrief()).execute({
      ads: [{ ...ANGLES[0], owner_words: "Stop wasting your Meta budget" }],
    }));
    expect(out.error).toMatch(/not settled yet/i);
    expect(out.words_the_user_never_wrote).toEqual([
      { ad_index: 0, quoted: "Stop wasting your Meta budget" },
    ]);
    expect(out.fix_unwritten).toMatch(/on_image_text instead/);
    expect(artDirectAd).not.toHaveBeenCalled();
  });

  // ⚠️ NO LENGTH CAP. The 60-character slot these tests once guarded was removed
  // 2026-08-19 — ours, not Meta's, never measured, and paid for by every headline.
  describe("a long line", () => {
    const LONG = "still losing money on Meta ads? let blot anlayze your campaign for free";

    it("sets the owner's long line as written, with nothing to negotiate", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withBrief()).execute({
        ads: [{ ...ANGLES[0], owner_words: LONG }],
      }));
      expect(out.error).toBeUndefined();
      expect(out.scenes[0].words_on_the_picture).toBe(LONG);
      expect(artDirectAd.mock.calls[0][0].headline).toBe(LONG);
    });

    it("does not fall back to Blot's own line", async () => {
      const out = JSON.parse(await createProposeAdScenesTool(withBrief()).execute({
        ads: [{ ...ANGLES[0], owner_words: LONG, on_image_text: "Stop wasting your Meta budget" }],
      }));
      expect(out.error).toBeUndefined();
      expect(out.scenes[0].words_on_the_picture).toBe(LONG);
    });
  });

  it("refuses the whole set, so half of it is never drafted against an open question", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(withBrief()).execute({
      ads: [
        { ...ANGLES[0], owner_words: "Still losing money on Meta ads?" },
        { ...ANGLES[1], owner_words: "A line nobody ever typed anywhere" },
      ],
    }));
    expect(out.error).toMatch(/not settled yet/i);
    expect(artDirectAd).not.toHaveBeenCalled();
  });
});

/**
 * ⚠️ THE OWNER CHANGED THE WORDS AND TWO OF THREE ADS KEPT THE OLD ONES. Live
 * 2026-08-19: exact headlines given for all three ads, Blot re-drafted ONE and
 * reported all three as revised. The other two rendered the wording drafted before
 * the request. The re-draft guard is right to refuse retyped angles — it just could
 * not tell a paraphrase from the owner changing their line.
 */
describe("propose_ad_scenes — the owner changes the words", () => {
  const BRIEF = "For ad 1 i want to keep the headline: Meta campaigns that run themselves. "
    + "For ad 2 use Still losing money on Meta ads.";
  const stored = (over = {}) => storedScene(over.ad_index ?? 0, {
    scene: "a shot on file", on_image_text: "One chat runs your whole Meta campaign", ...over,
  });
  const withStored = (scenes, history = BRIEF) => ctx({
    conversation: { metadata: { approved_ad_scenes: { scenes } } },
    history: [{ role: "user", content: history }],
  });

  it("re-draws the ad whose words the owner changed, without a revise", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(withStored([stored()])).execute({
      ads: [{ ...ANGLES[0], owner_words: "Meta campaigns that run themselves" }],
    }));
    expect(out.scenes).toHaveLength(1);
    expect(out.scenes[0].words_on_the_picture).toBe("Meta campaigns that run themselves");
    expect(artDirectAd).toHaveBeenCalledTimes(1);
  });

  it("re-draws ONLY the ads whose words moved", async () => {
    const scenes = [
      stored(),
      stored({ ad_index: 1, on_image_text: "Still losing money on Meta ads" }),
    ];
    const out = JSON.parse(await createProposeAdScenesTool(withStored(scenes)).execute({
      ads: [
        { ...ANGLES[0], owner_words: "Meta campaigns that run themselves" },
        { ...ANGLES[1], owner_words: "Still losing money on Meta ads" },
      ],
    }));
    expect(out.scenes.map((s) => s.ad_index)).toEqual([0]);
    expect(artDirectAd).toHaveBeenCalledTimes(1);
  });

  // ⚠️ The loop this guard exists for: the model retypes and paraphrases angles every
  // turn, and inferring a redraw from that spent real money on every lap.
  it("does not re-draw when only Blot's own wording moved", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(withStored([stored()])).execute({
      ads: [{ ...ANGLES[0], on_image_text: "A line Blot just reworded" }],
    }));
    expect(out.scenes).toBeUndefined();
    expect(artDirectAd).not.toHaveBeenCalled();
  });

  it("hands the stored shots back unchanged when nothing moved", async () => {
    const out = JSON.parse(await createProposeAdScenesTool(withStored([stored()])).execute({
      ads: [{ ...ANGLES[0], owner_words: "One chat runs your whole Meta campaign" }],
    }));
    expect(out.scenes).toBeUndefined();
    expect(artDirectAd).not.toHaveBeenCalled();
  });

  it("stores the approved words on the shot, so the build can render them", async () => {
    await createProposeAdScenesTool(withStored([])).execute({
      ads: [{ ...ANGLES[0], owner_words: "Meta campaigns that run themselves" }],
    });
    const saved = persistApprovedScenes.mock.calls[0][0].scenes;
    expect(saved[0].on_image_text).toBe("Meta campaigns that run themselves");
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
    expect(out.awaiting_approval).toEqual([1]);
    // The key stays 0-based; what Blot says is the 1-based label.
    expect(out.say_to_user).toMatch(/^Ad 2 still needs the user's go/);
  });

  /**
   * ⚠️ THE APPROVAL THAT STAMPED THE WRONG SHOT. Live twice. 2026-08-18: the owner
   * asked for lighter backgrounds, Blot promised blush and cream and approved the two
   * deep-violet shots 22 seconds later. 2026-08-19: the owner asked ad 1 to copy a
   * shared reference, Blot said "Ad 1 is updated to copy that layout exactly" and never
   * called propose_ad_scenes. Both times the change existed only in the reply.
   *
   * The gate used to hunt for direction in the owner's WORDING and missed the second
   * case completely — no word list holds "copy" and "branding" and every phrasing. Now
   * Blot declares what it redrew and the shot on file has to agree.
   */
  it("refuses when a shot Blot says it redrew never moved", async () => {
    const violet = "Flat brand-colour field, edge to edge, in deep muted violet (#795DA5).";
    const conv = withDrafts([drafted({ scene: violet, drafted_at: "2026-08-18T22:01:24.000Z" })]);
    conv.history = [
      { role: "user", content: "i want lighter colors for the background.",
        created_at: "2026-08-18T22:02:00.000Z" },
      { role: "user", content: "yes", created_at: "2026-08-18T22:02:22.000Z" },
    ];
    const out = JSON.parse(await createConfirmAdScenesTool(conv).execute({ redrew: [0] }));

    expect(out.error).toMatch(/still the old one/i);
    expect(out.not_actually_redrawn).toEqual([0]);
    expect(out.fix).toMatch(/propose_ad_scenes/);
    expect(persistApprovedScenes).not.toHaveBeenCalled();
  });

  // ⚠️ NO VOCABULARY. The same refusal, on a request no word list would recognise —
  // this is conv f54c1e75, where the gate that read wording let it straight through.
  it("refuses a claimed replication that never happened", async () => {
    const conv = withDrafts([drafted({ drafted_at: "2026-08-19T05:49:44.500Z" })]);
    conv.history = [
      { role: "user", content: "update ad 1, to copy this ad #Automation.png for blot",
        created_at: "2026-08-19T05:53:56.000Z" },
      { role: "user", content: "yes", created_at: "2026-08-19T05:55:21.000Z" },
    ];
    const out = JSON.parse(await createConfirmAdScenesTool(conv).execute({ redrew: [0] }));
    expect(out.not_actually_redrawn).toEqual([0]);
    expect(persistApprovedScenes).not.toHaveBeenCalled();
  });

  it("approves the redraw that did happen", async () => {
    const conv = withDrafts([drafted({ drafted_at: "2026-08-19T05:54:10.000Z" })]);
    conv.history = [
      { role: "user", content: "copy the reference on ad 1",
        created_at: "2026-08-19T05:53:56.000Z" },
      { role: "user", content: "yes", created_at: "2026-08-19T05:55:21.000Z" },
    ];
    const out = JSON.parse(await createConfirmAdScenesTool(conv).execute({ redrew: [0] }));
    expect(out.error).toBeUndefined();
    expect(persistApprovedScenes).toHaveBeenCalled();
  });

  it("approves normally when the owner has only said go since the draft", async () => {
    const conv = withDrafts([drafted({ drafted_at: "2026-08-18T22:01:24.000Z" })]);
    conv.history = [
      { role: "user", content: "yes", created_at: "2026-08-18T22:02:00.000Z" },
    ];
    const out = JSON.parse(await createConfirmAdScenesTool(conv).execute({}));
    expect(out.error).toBeUndefined();
    expect(out.approved_ad_indexes).toEqual([0]);
  });

  it("approves when the shot carries no drafted_at, so old drafts still confirm", async () => {
    const conv = withDrafts([drafted()]);
    conv.history = [
      { role: "user", content: "make the background lighter", created_at: "2026-08-18T22:02:00.000Z" },
    ];
    const out = JSON.parse(await createConfirmAdScenesTool(conv).execute({}));
    expect(out.approved_ad_indexes).toEqual([0]);
  });

  /**
   * ⚠️ AN APPROVAL CANNOT REACH FORWARD IN TIME. Live 2026-08-18: Blot described
   * three pictures it had not drafted, the owner said "Great, build it" at
   * 23:05:42, and propose_ad_scenes ran for the first time at 23:06:01. Blot then
   * asked again, which is the right recovery — but confirming on the spot was one
   * model decision away, and would have rendered three pictures nobody had read.
   */
  it("refuses shots drafted after the owner last spoke", async () => {
    const conv = withDrafts([
      drafted({ drafted_at: "2026-08-18T23:06:01.780Z" }),
      drafted({ ad_index: 1, drafted_at: "2026-08-18T23:06:01.780Z" }),
    ]);
    conv.history = [
      { role: "user", content: "Great, build it", created_at: "2026-08-18T23:05:42.391Z" },
    ];
    const out = JSON.parse(await createConfirmAdScenesTool(conv).execute({}));

    expect(out.error).toMatch(/have not seen them/i);
    expect(out.unseen_ad_indexes).toEqual([0, 1]);
    expect(out.fix).toMatch(/wait for their go/i);
    expect(persistApprovedScenes).not.toHaveBeenCalled();
  });

  it("approves the normal order, where the shot was drafted before they said go", async () => {
    const conv = withDrafts([drafted({ drafted_at: "2026-08-18T23:06:01.780Z" })]);
    conv.history = [
      { role: "user", content: "here are my angles", created_at: "2026-08-18T23:04:21.000Z" },
      { role: "assistant", content: "Here are the three shots.", created_at: "2026-08-18T23:06:07.000Z" },
      { role: "user", content: "looks good, go", created_at: "2026-08-18T23:07:10.000Z" },
    ];
    const out = JSON.parse(await createConfirmAdScenesTool(conv).execute({}));
    expect(out.error).toBeUndefined();
    expect(out.approved_ad_indexes).toEqual([0]);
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

/**
 * ⚠️ THE MARK MUST BE IN THE SCENE THE OWNER APPROVES.
 *
 * generateOneCreative resolves the logo and wires it into the render, but an approved
 * scene SKIPS the art director entirely — so unless the mark is written into the scene
 * HERE, that wiring is dead code for every campaign ad. Dogfooded 2026-08-11: a NomoHaus
 * ad came back beautiful and completely anonymous.
 */
describe("signing the ad", () => {
  it("passes the mark to the art director so it lands in the approved scene", async () => {
    fetchProductGrounding.mockResolvedValue({ title: "Ellie Pad", image_url: "https://cdn/ellie.png" });
    resolveBrandLogoUrl.mockResolvedValue("https://cdn/logo.png");
    await createProposeAdScenesTool(ctx()).execute({ ads: [ANGLES[0]] });
    expect(artDirectAd.mock.calls[0][0].brandMark).toEqual(
      expect.objectContaining({ name: "Blot", hasArtwork: true, soleImage: false }),
    );
  });

  /**
   * ⚠️⚠️ THIS TEST ASSERTED THE OPPOSITE, AND THE OPPOSITE SHIPPED A DOUBLE SIGNATURE.
   *
   * It used to require hasArtwork:false with no product photo — a deliberate choice,
   * made because handing a model ONE image gets that image rendered as the product,
   * and this pipeline had the scar. Then the render changed to attach the real logo
   * to every ad, productless ones included, and this side was not moved with it. The
   * scene was written on the "no artwork" branch, which asks for the name set as
   * plain type, and the artwork was attached on top: Blot ads came back carrying the
   * ghost mark in one corner and the typed word "Blot" in another (2026-08-17).
   *
   * The original worry is now handled where it belongs — `soleImage` tells the art
   * director in words that the lone attachment is a signature and the picture is
   * built from the scene. So artwork is correct here, and the flag is the guard.
   */
  it("signs with the real artwork even with no product photo, flagged as the sole image", async () => {
    fetchProductGrounding.mockResolvedValue(null);
    resolveBrandLogoUrl.mockResolvedValue("https://cdn/logo.png");
    await createProposeAdScenesTool(ctx()).execute({ ads: [ANGLES[0]] });
    expect(artDirectAd.mock.calls[0][0].brandMark)
      .toEqual({ name: "Blot", hasArtwork: true, soleImage: true });
  });

  it("falls back to setting the name as type when there is no logo on file", async () => {
    fetchProductGrounding.mockResolvedValue(null);
    resolveBrandLogoUrl.mockResolvedValue(null);
    await createProposeAdScenesTool(ctx()).execute({ ads: [ANGLES[0]] });
    expect(artDirectAd.mock.calls[0][0].brandMark)
      .toEqual({ name: "Blot", hasArtwork: false, soleImage: false });
  });
});

/**
 * ⚠️ A VIDEO AD'S FRAME IS NOT A STILL AD'S FRAME.
 *
 * Dogfooded 2026-08-12 on the campaign path. This tool had no idea an ad was a video, so
 * it drafted "the pad caught mid-toss into an open washing machine" with a handwritten
 * annotation and an arrow. Both halves of that broke in the render:
 *
 *   the words did not survive — the arrow was gone by 3.15s and the lettering had drifted
 *   by 4.41s, because generation cannot hold type steady for five seconds;
 *
 *   the product left the frame — image-to-video CONTINUES the action a frame depicts, so
 *   a pad caught MID-TOSS completed its toss and the ad ended on an empty drum.
 *
 * Guarded in the tool rather than the schema text, because the schema tells the model to
 * write on_image_text for every ad and that instruction wins on a busy turn.
 */
describe("drafting the frame for a video ad", () => {
  const washable = () => strategyRecord({
    ads: [strategyAd("Machine washable", "Just toss it in", "hates scrubbing pet beds")],
  });
  // ⚠️ on_image_text is added only for the IMAGE cases now. Passing it alongside
  // media_format:"video" is REFUSED outright (see "refusing on-image text for a video"), so a
  // fixture that sends both no longer reaches the art director at all.
  const oneAd = (over = {}) => ([{
    ad_index: 0,
    ...(over.media_format === "video" ? {} : { on_image_text: "Machine washable. Just toss it in." }),
    ...over,
  }]);

  async function draft(over) {
    const tool = createProposeAdScenesTool(ctx({ strategy: washable() }));
    await tool.execute({ ads: oneAd(over) });
    return artDirectAd.mock.calls[0][0];
  }

  it("gives the art director NO headline for a video", async () => {
    const args = await draft({ media_format: "video" });
    expect(args.headline).toBeNull();
  });

  it("still sets the claim in the picture for an image ad", async () => {
    const args = await draft({ media_format: "image" });
    expect(args.headline).toBe("Machine washable. Just toss it in.");
  });

  it("treats a missing format as an image, so nothing silently loses its claim", async () => {
    const args = await draft({});
    expect(args.headline).toBe("Machine washable. Just toss it in.");
  });

  it("tells the art director the frame will move and must carry no lettering", async () => {
    const args = await draft({ media_format: "video" });
    expect(args.userScene).toMatch(/FIVE-SECOND CLIP/i);
    expect(args.userScene).toMatch(/NO words/);
  });

  // ⚠️ THIS FLIPPED with the move to reference-to-video. While a clip was made by ANIMATING
  // a still, the lock had to forbid an action (i2v continues whatever the frame depicts, so
  // "mid-toss" ended on an empty drum). That produced clips where nothing happened. Now the
  // scene is BUILT around the product, so an action is required instead.
  it("requires one continuous action, not a frozen moment", async () => {
    const args = await draft({ media_format: "video" });
    expect(args.userScene).toMatch(/ONE CONTINUOUS ACTION/i);
    expect(args.userScene).toMatch(/WHAT HAPPENS, not a frozen moment/i);
  });

  it("still holds the one-beat rule, because the model interpolates rather than cuts", async () => {
    const args = await draft({ media_format: "video" });
    expect(args.userScene).toMatch(/INTERPOLATES rather than cuts/i);
  });

  it("still demands the product be whole when the action finishes", async () => {
    expect((await draft({ media_format: "video" })).userScene).toMatch(/fully in frame/i);
  });

  it("keeps the user's own change as the lead, with the lock appended", async () => {
    const tool = createProposeAdScenesTool(ctx({
      strategy: washable(),
      conversation: { metadata: { approved_ad_scenes: { scenes: [
        { ad_index: 0, angle_label: "Machine washable", scene: "old shot", source: "blot" },
      ] } } },
    }));
    await tool.execute({
      ads: oneAd({ media_format: "video" }),
      revise: { ad_index: 0, user_change: "show it in a utility room" },
    });
    const args = artDirectAd.mock.calls[0][0];
    expect(args.userScene.startsWith("show it in a utility room")).toBe(true);
    expect(args.userScene).toMatch(/FIVE-SECOND CLIP/i);
  });

  it("leaves an image ad's user change untouched", async () => {
    const tool = createProposeAdScenesTool(ctx({
      strategy: washable(),
      conversation: { metadata: { approved_ad_scenes: { scenes: [
        { ad_index: 0, angle_label: "Machine washable", scene: "old shot", source: "blot" },
      ] } } },
    }));
    await tool.execute({
      ads: oneAd({ media_format: "image" }),
      revise: { ad_index: 0, user_change: "show it in a utility room" },
    });
    expect(artDirectAd.mock.calls[0][0].userScene).toBe("show it in a utility room");
  });
});

/**
 * ⚠️ AND WHAT BLOT READS OUT MUST MATCH WHAT GETS MADE.
 *
 * The headline guard alone was not enough. The tool still RETURNED on_image_text for a
 * video, so live Blot read "Words on the image: 'Toss it in the wash. Done.'" to the owner
 * — who would then approve text the frame was never going to have. Same bug as before,
 * inverted: the approval and the artefact disagree, just in the other direction.
 */
describe("what the owner is told a video ad says", () => {
  const tossItIn = () => ctx({
    strategy: strategyRecord({
      ads: [strategyAd("Machine washable", "Toss it in the wash", "hates scrubbing pet beds")],
    }),
  });

  async function result(media_format) {
    const tool = createProposeAdScenesTool(tossItIn());
    const out = JSON.parse(await tool.execute({
      ads: [{ ad_index: 0, on_image_text: "Toss it in the wash. Done.", media_format }],
    }));
    return out;
  }

  // The well-formed video call: no on_image_text at all, which is the contract now.
  async function resultNoText(media_format) {
    const tool = createProposeAdScenesTool(tossItIn());
    return JSON.parse(await tool.execute({ ads: [{ ad_index: 0, media_format }] }));
  }

  it("never mentions words on the picture for a video", async () => {
    expect(JSON.stringify(await result("video"))).not.toMatch(/Toss it in the wash/);
  });

  // ⚠️ Suppressing the echo was NOT enough live: the model narrates its own arguments, so
  // it still told the owner "On-image text: 'Toss it in. Pull it out clean.'" about an ad
  // that carries none. The result has to say so explicitly.
  it("tells the model out loud there are no words, so it stops reading its own input back", async () => {
    // No on_image_text here: passing one with video is REFUSED, so this asserts the belt-and-
    // braces note that fires on a well-formed video call.
    const out = await resultNoText("video");
    expect(JSON.stringify(out)).toMatch(/NONE/);
    expect(JSON.stringify(out)).toMatch(/Do NOT mention any on-image text/i);
  });

  it("says nothing of the kind for an image ad", async () => {
    expect(JSON.stringify(await result("image"))).not.toMatch(/Do NOT mention any on-image text/i);
  });

  it("still surfaces the claim for an image ad, which needs it", async () => {
    expect(JSON.stringify(await result("image"))).toMatch(/Toss it in the wash/);
  });
});

/**
 * ⚠️ GUARDS, BECAUSE THE PROSE DID NOT HOLD.
 *
 * Live 2026-08-12, in ONE drafted video shot, the model broke three rules it had been given:
 * three beats ("a dog finishes using the pad, a hand picks it up, carries it to the machine,
 * and drops it in"), the product out of frame at the end ("ends on the closed machine door"),
 * and on-image text — narrated in the same breath as "no words on screen. The action does all
 * the talking." All three were in the lock. None survived a busy turn.
 */
describe("refusing on-image text for a video", () => {
  // ⚠️ Its OWN setup: this describe sits outside the one holding the shared beforeEach, so
  // without this the art-director mock and the mirroring persist are whatever a previous test
  // left behind.
  beforeEach(() => {
    vi.clearAllMocks();
    persistApprovedScenes.mockImplementation(mirroringPersist);
    fetchProductGrounding.mockResolvedValue(null);
    artDirectAd.mockImplementation(async ({ angle }) => ({
      prompt: `a shot for ${angle.label}`, summary: "one line",
    }));
  });

  it("refuses the call rather than quietly ignoring the words", async () => {
    const tool = createProposeAdScenesTool(ctx());
    const out = JSON.parse(await tool.execute({
      ads: [{ ad_index: 0, media_format: "video", on_image_text: "Toss it in." }],
    }));
    expect(out.error).toMatch(/carries no words in the picture/i);
    expect(out.ads_at_fault).toEqual([0]);
    expect(artDirectAd).not.toHaveBeenCalled();
  });

  it("names the fix, so the retry is obvious", async () => {
    const tool = createProposeAdScenesTool(ctx());
    const out = JSON.parse(await tool.execute({
      ads: [{ ad_index: 0, media_format: "video", on_image_text: "Toss it in." }],
    }));
    expect(out.suggestion).toMatch(/OMITTED/);
    expect(out.suggestion).toMatch(/burned on/);
  });

  it("leaves an image ad alone", async () => {
    const tool = createProposeAdScenesTool(ctx());
    const out = JSON.parse(await tool.execute({
      ads: [{ ad_index: 0, media_format: "image", on_image_text: "Toss it in." }],
    }));
    expect(out.error).toBeUndefined();
    expect(artDirectAd).toHaveBeenCalled();
  });
});

describe("reading the drafted action back against the bar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    persistApprovedScenes.mockImplementation(mirroringPersist);
    fetchProductGrounding.mockResolvedValue(null);
  });

  const draftWith = async (motion) => {
    artDirectAd.mockImplementation(async ({ angle }) => ({
      prompt: `a shot for ${angle.label}`, summary: "one line", motion,
    }));
    const tool = createProposeAdScenesTool(ctx());
    return JSON.parse(await tool.execute({
      ads: [{ ad_index: 0, media_format: "video" }],
    }));
  };

  // The real shot from the live run.
  it("rejects the three-beat shot that would morph", async () => {
    const out = await draftWith(
      "A dog finishes using the pad. A hand picks it up, then carries it to an open washing machine, and drops it in.",
    );
    expect(out.not_filmable).toHaveLength(1);
    expect(out.not_filmable[0].fix.join(" ")).toMatch(/ONE continuous action|10s/i);
  });

  it("tells the model not to describe an unfilmable shot to the user", async () => {
    const out = await draftWith("A dog settles on it, then a hand carries it to the machine.");
    expect(out.say_nothing_about_these).toMatch(/Do NOT/);
    expect(out.say_nothing_about_these).toMatch(/revise/);
  });

  it("accepts a single continuous action", async () => {
    const out = await draftWith("A dog steps onto the pad and settles down, the whole pad in frame.");
    expect(out.not_filmable).toBeUndefined();
    expect(out.scenes).toHaveLength(1);
  });

  it("passes the action through to the owner as what_happens", async () => {
    const out = await draftWith("A dog steps onto the pad and settles down, the whole pad in frame.");
    expect(out.scenes[0].what_happens).toMatch(/A dog steps onto the pad/);
  });

  it("does not check an image ad's shot, because it has none", async () => {
    artDirectAd.mockImplementation(async () => ({ prompt: "a still", summary: "s", motion: null }));
    const tool = createProposeAdScenesTool(ctx());
    const out = JSON.parse(await tool.execute({
      ads: [{ ad_index: 0, media_format: "image", on_image_text: "Claim" }],
    }));
    expect(out.not_filmable).toBeUndefined();
  });
});

/**
 * ⚠️ THE ART DIRECTOR NEVER SAW THE OWNER'S FIRST WORDS. `userScene` — the input
 * behind the prompt's [THE USER ASKED FOR THIS — NON-NEGOTIABLE] block — was fed
 * only from `revise.user_change`, which does not exist until a shot has already
 * been drafted. So anything said in the opening brief was silently dropped and the
 * owner had to see a wrong ad before they could be heard the first time.
 */
describe("owner direction on the FIRST draft", () => {
  it("passes what they said about the look through to the art director", async () => {
    await createProposeAdScenesTool(ctx()).execute({
      ads: [{ ...ANGLES[0], user_direction: "put it on a dark marble counter" }],
    });
    expect(artDirectAd.mock.calls[0][0].userScene).toBe("put it on a dark marble counter");
  });

  it("leaves the art director free when they said nothing about the look", async () => {
    await createProposeAdScenesTool(ctx()).execute({ ads: [ANGLES[0]] });
    expect(artDirectAd.mock.calls[0][0].userScene).toBeNull();
  });

  it("prefers a revision, which is the more recent thing they said", async () => {
    const conv = ctx();
    await createProposeAdScenesTool(conv).execute({
      ads: [{ ...ANGLES[0], user_direction: "dark background" }],
    });
    artDirectAd.mockClear();
    await createProposeAdScenesTool(conv).execute({
      ads: [{ ...ANGLES[0], user_direction: "dark background" }],
      revise: { ad_index: 0, user_change: "actually make it light" },
    });
    expect(artDirectAd.mock.calls[0][0].userScene).toBe("actually make it light");
  });
});
