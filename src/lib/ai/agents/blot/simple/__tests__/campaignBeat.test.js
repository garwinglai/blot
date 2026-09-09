import { describe, it, expect } from "vitest";
import {
  BEATS,
  resolveCampaignBeat,
  beatEffort,
  renderBeatBlock,
} from "../campaignBeat";
import { EFFORT_TIERS } from "@/lib/ai/shared/chatThinking";

/**
 * The beat decides two things that are expensive to get wrong: which single
 * question Blot asks, and whether the turn buys the max thinking tier. Both are
 * asserted here rather than trusted, because the ladder is derived from
 * conversation metadata that other code writes.
 */

const approved = (i) => ({ ad_index: i, scene: "a shot", approved_at: "2026-09-09T00:00:00Z" });
const drafted = (i) => ({ ad_index: i, scene: "a shot", approved_at: null });

describe("resolveCampaignBeat", () => {
  it("walks the ladder as the conversation fills state in", () => {
    expect(resolveCampaignBeat({})).toBe(BEATS.PRODUCT);
    expect(resolveCampaignBeat({ activeProductId: "p1" })).toBe(BEATS.BUDGET);
    expect(resolveCampaignBeat({ activeProductId: "p1", economicsPin: { product_id: "p1" } }))
      .toBe(BEATS.ANGLES);
  });

  it("treats a drafted-but-unapproved set as the picture beat, and a fully approved one as the build", () => {
    const base = { activeProductId: "p1", economicsPin: {} };
    expect(resolveCampaignBeat({ ...base, adScenes: [approved(0), drafted(1)] })).toBe(BEATS.PICTURES);
    expect(resolveCampaignBeat({ ...base, adScenes: [approved(0), approved(1)] })).toBe(BEATS.BUILD);
  });

  it("lets scenes outrank the earlier rungs", () => {
    // A shot cannot exist before a product and a budget were settled, so if the
    // earlier fields are somehow empty it is those that are stale, not the scenes.
    expect(resolveCampaignBeat({ adScenes: [drafted(0)] })).toBe(BEATS.PICTURES);
  });

  it("goes to review once a plan exists, whatever the scenes say", () => {
    // ⚠️ Approved scenes are never cleared from the conversation, so without this
    // precedence every turn after a build would still read as the build beat — and
    // would keep buying max effort forever.
    expect(resolveCampaignBeat({ adScenes: [approved(0)], activePlanId: "plan-1" })).toBe(BEATS.REVIEW);
  });

  it("hands analyze and live-campaign turns to the managing beat", () => {
    expect(resolveCampaignBeat({ mode: "analyze", activePlanId: "plan-1" })).toBe(BEATS.MANAGING);
    expect(resolveCampaignBeat({ hasCampaignContext: true, activeProductId: "p1" })).toBe(BEATS.MANAGING);
  });
});

describe("beatEffort", () => {
  it("reserves the deep tier for the one beat that spends money", () => {
    // ⚠️ ANGLES AND PICTURES ARE MID, NOT DEEP, and that distinction is the whole
    // fix. When all three were deep, a beat that spans several turns put five of
    // seven turns in a live build on max effort and the median turn went from 29s
    // to 64s — worse than the always-on behaviour being removed.
    expect(beatEffort(BEATS.BUILD)).toBe(EFFORT_TIERS.DEEP);
    expect(beatEffort(BEATS.ANGLES)).toBe(EFFORT_TIERS.MID);
    expect(beatEffort(BEATS.PICTURES)).toBe(EFFORT_TIERS.MID);
    expect(beatEffort(BEATS.ANGLES)).not.toBe(EFFORT_TIERS.DEEP);
  });

  it("leaves the question-only beats on base", () => {
    // Asking which product and asking for a number are one-line questions. These
    // being base is the point — they were max effort for months.
    expect(beatEffort(BEATS.PRODUCT)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(BEATS.BUDGET)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(BEATS.REVIEW)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(BEATS.MANAGING)).toBe(EFFORT_TIERS.BASE);
    expect(beatEffort(undefined)).toBe(EFFORT_TIERS.BASE);
  });
});

describe("renderBeatBlock", () => {
  it("names the beat, caps the question count, and says what is not this turn", () => {
    const block = renderBeatBlock(BEATS.BUDGET);
    expect(block).toContain("[THIS TURN — budget]");
    expect(block).toContain("at most one question");
    expect(block).toContain("NOT THIS TURN");
  });

  it("always says the conversation outranks it", () => {
    // No hard blocks: an upper-funnel campaign never writes an economics pin, so the
    // ladder can sit on `budget` after the budget is long settled. The escape hatch
    // is what keeps a wrong read from becoming a stuck loop.
    for (const beat of [BEATS.PRODUCT, BEATS.BUDGET, BEATS.ANGLES, BEATS.PICTURES, BEATS.BUILD, BEATS.REVIEW]) {
      expect(renderBeatBlock(beat), beat).toContain("not a gate");
    }
  });

  it("puts the lead destination ahead of the angles on a LEADS campaign", () => {
    // ⚠️ Observed twice live: the destination question arrived AFTER the angles were
    // locked (2026-09-09 run 2) and then AFTER three shots were drafted (run 3), so
    // the pictures were drawn without knowing where the ad sends people. It drifts
    // later whenever nothing names it at the right moment.
    const leads = renderBeatBlock(BEATS.ANGLES, { objective: "LEADS" });
    expect(leads).toMatch(/BEFORE THE ANGLES/);
    expect(leads).toMatch(/where leads are captured/i);
    // Meta's own spelling has to work too — the pin normalizes, callers may not.
    expect(renderBeatBlock(BEATS.ANGLES, { objective: "OUTCOME_LEADS" })).toBe(leads);
  });

  it("leaves the angles beat alone on every other objective", () => {
    const plain = renderBeatBlock(BEATS.ANGLES);
    expect(plain).not.toMatch(/BEFORE THE ANGLES/);
    for (const objective of ["SALES", "OUTCOME_SALES", "TRAFFIC", null, undefined]) {
      expect(renderBeatBlock(BEATS.ANGLES, { objective }), String(objective)).toBe(plain);
    }
  });

  it("does not let the objective leak into any other beat", () => {
    for (const beat of [BEATS.PRODUCT, BEATS.BUDGET, BEATS.PICTURES, BEATS.BUILD, BEATS.REVIEW]) {
      expect(renderBeatBlock(beat, { objective: "LEADS" }), beat).toBe(renderBeatBlock(beat));
    }
  });

  it("stays silent where it has nothing to add", () => {
    // The managing path already carries CAMPAIGN_ANALYST_DISCIPLINE; a second voice
    // naming a topic there would be two prompts arguing about the same job.
    expect(renderBeatBlock(BEATS.MANAGING)).toBe("");
    expect(renderBeatBlock("something-new")).toBe("");
  });

  it("covers every beat the resolver can return", () => {
    // Adding a beat without guidance should fail here, not ship a silent turn.
    const covered = Object.values(BEATS).filter((b) => b !== BEATS.MANAGING);
    for (const beat of covered) expect(renderBeatBlock(beat), beat).not.toBe("");
  });
});
