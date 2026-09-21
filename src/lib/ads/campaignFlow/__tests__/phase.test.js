import { describe, it, expect } from "vitest";
import { resolveCampaignPhase, phaseSettings, hasCampaignIntent, PHASES } from "../phase";
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";

const research = (over = {}) => ({ product_id: "p1", gaps: [], continued_without_at: null, ...over });
const ads = [{ creative_source: "owner_asset", asset_id: "a1" }, { creative_source: "generate" }];
const strategy = (over = {}) => ({ version: 2, product_id: "p1", current: 1, versions: [{ n: 1, strategy: { ads } }], ...over });
const angles = (over = {}) => ({ version: 1, product_id: "p1", current: 1, versions: [{ n: 1, ads }], ...over });
const agreedAngles = () => angles({ agreed_at: "t", agreed_version: 1 });
const base = { campaignIntent: true, activeProductId: "p1", angles: agreedAngles() };

describe("resolveCampaignPhase", () => {
  it("walks intake, product, gaps, build on saved artifacts", () => {
    expect(resolveCampaignPhase({ ...base })).toBe(PHASES.INTAKE);
    expect(resolveCampaignPhase({ ...base, productCheck: { product_id: "p1", gaps: [{ id: "price" }], continued_without_at: null } })).toBe(PHASES.PRODUCT);
    expect(resolveCampaignPhase({ ...base, productCheck: { product_id: "p1", gaps: [{ id: "price" }], continued_without_at: "t" } })).toBe(PHASES.INTAKE);
    expect(resolveCampaignPhase({ ...base, activeProductId: null, research: research() })).toBe(PHASES.INTAKE);
    expect(resolveCampaignPhase({ ...base, research: research({ gaps: [{ id: "meta_connection" }] }) })).toBe(PHASES.GAPS);
    expect(resolveCampaignPhase({ ...base, research: research({ gaps: [{ id: "meta_connection" }], continued_without_at: "t" }) })).toBe(PHASES.BUILD);
    expect(resolveCampaignPhase({ ...base, research: research() })).toBe(PHASES.BUILD);
  });

  /**
   * ⚠️ THE ONE APPROVAL LEFT. The ads are the half the owner can actually judge, so the
   * build waits on their go — and a revision after it reopens the step, because they
   * agreed ads that have since been rewritten.
   */
  it("works out the ads with them before anything is planned", () => {
    const afterGaps = { ...base, research: research() };
    expect(resolveCampaignPhase({ ...afterGaps, angles: null })).toBe(PHASES.ANGLES);
    expect(resolveCampaignPhase({ ...afterGaps, angles: angles() })).toBe(PHASES.ANGLES);
    expect(resolveCampaignPhase({ ...afterGaps, angles: agreedAngles() })).toBe(PHASES.BUILD);

    const revised = angles({ current: 2, versions: [{ n: 1, ads }, { n: 2, ads }], agreed_at: "t", agreed_version: 1 });
    expect(resolveCampaignPhase({ ...afterGaps, angles: revised })).toBe(PHASES.ANGLES);
  });

  // ⚠️ THE WHOLE POINT OF THE ONE-SHOT. Research finds plenty that would improve the plan;
  // stopping for any of it is the questionnaire this replaced. Only a gap that leaves
  // nothing real to plan from earns a turn — the rest is reported in the handoff.
  it("does not stop for a gap that is merely worth knowing", () => {
    expect(resolveCampaignPhase({ ...base, research: research({ gaps: [{ id: "margin" }, { id: "voice" }] }) })).toBe(PHASES.BUILD);
    expect(resolveCampaignPhase({ ...base, research: research({ gaps: [{ id: "margin" }, { id: "ad_account_choice" }] }) })).toBe(PHASES.GAPS);
  });

  // Writing the strategy and building it are one turn, so a recorded strategy does not
  // move the step. It is the same BUILD turn, resumed.
  it("stays on the build with a strategy already recorded", () => {
    expect(resolveCampaignPhase({ ...base, research: research(), strategy: strategy() })).toBe(PHASES.BUILD);
  });

  it("leaves a live campaign, a plan, and a picture request alone", () => {
    expect(resolveCampaignPhase({ ...base, hasCampaignContext: true })).toBe(PHASES.MANAGING);
    expect(resolveCampaignPhase({ ...base, activePlanId: "plan" })).toBe(PHASES.REVIEW);
    expect(resolveCampaignPhase({ activeProductId: "p1" })).toBe(PHASES.CREATIVE);
    expect(resolveCampaignPhase({})).toBeNull();
  });
});

describe("hasCampaignIntent", () => {
  it("reads artifacts only", () => {
    expect(hasCampaignIntent({ conversation: { metadata: { active_product_id: "p1" } } })).toBe(false);
    expect(hasCampaignIntent({ conversation: { metadata: { build_method: { choice: "blot" } } } })).toBe(true);
    expect(hasCampaignIntent({ research: research() })).toBe(true);
  });
});

describe("phaseSettings", () => {
  it("puts the build on Opus, first attempt and resumed alike", () => {
    expect(phaseSettings(PHASES.BUILD)).toMatchObject({ effortTier: EFFORT_TIERS.MID, forcedModel: "claude-opus", writesStrategy: true, buildsCampaign: true });
    expect(phaseSettings(PHASES.BUILD, { strategy: strategy() })).toMatchObject({ effortTier: EFFORT_TIERS.MID, forcedModel: "claude-opus", writesStrategy: false, buildsCampaign: true });
    expect(phaseSettings(PHASES.INTAKE).effortTier).toBe(EFFORT_TIERS.BASE);
    expect(phaseSettings(PHASES.GAPS).restingStatus).toBe("Going over what's missing...");
  });

  // The panel opens on this flag the moment the turn starts, so a question step must
  // never carry it: it would put a building spinner up over a turn that is asking.
  it("only the build claims to be building", () => {
    for (const phase of [PHASES.INTAKE, PHASES.PRODUCT, PHASES.GAPS, PHASES.ANGLES, PHASES.REVIEW, PHASES.MANAGING, PHASES.CREATIVE]) {
      expect(phaseSettings(phase).buildsCampaign, phase).toBe(false);
    }
  });

  it("says how long the build takes, since it follows turns that answered in seconds", () => {
    expect(phaseSettings(PHASES.BUILD).restingStatus).toContain("2-3 minutes");
    // A resumed turn has only the build left, so it promises no minutes it can't keep.
    expect(phaseSettings(PHASES.BUILD, { strategy: strategy() }).restingStatus).not.toContain("minutes");
  });

  // The copy is the product, so the ads are written on the strongest model too. Writing
  // the first set is the long part; answering a question about it is not.
  it("puts the ads on Opus and only promises the wait while they are being written", () => {
    expect(phaseSettings(PHASES.ANGLES)).toMatchObject({ forcedModel: "claude-opus", buildsCampaign: false });
    expect(phaseSettings(PHASES.ANGLES).restingStatus).toContain("about a minute");
    expect(phaseSettings(PHASES.ANGLES, { angles: angles() }).restingStatus).not.toContain("minute");
  });
});
