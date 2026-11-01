import { describe, it, expect } from "vitest";
import { buildBlockers } from "../buildCampaignMerged";
import { setupActionTools } from "../campaignSetupActions";
import { saveSetup, missingIntake } from "@/lib/ads/campaignFlow/setup/saveSetup";
import { buildSimpleTools } from "@/lib/ai/agents/blot/simple/buildSimpleTools";

const P = "prod-1";
const research = (gaps = [], extra = {}) => ({ version: 1, product_id: P, intake: {}, sections: {}, gaps, ...extra });
const concepts = { version: 1, product_id: P, current: 1, versions: [{ n: 1, concepts: [{ id: "1" }] }], chosen: [{ id: "1" }], chosen_at: "t", chosen_version: 1 };
const conv = (metadata) => ({ metadata });

// The checks only the step machine used to enforce, now the build's own (step 4, 2026-10-31).
describe("build_campaign refuses until a build's needs are settled", () => {
  it("needs research first", () => {
    expect(buildBlockers(conv({}), P)[0]).toMatch(/No research yet/);
  });

  it("holds for an open question only the owner can answer, until they go on without", () => {
    const gap = { id: "lead_value", label: "Close rate", why: "x", fix: { kind: "ask" } };
    expect(buildBlockers(conv({ campaign_research: research([gap]), campaign_concepts: concepts }), P).join(" ")).toMatch(/Close rate/);
    expect(buildBlockers(conv({ campaign_research: research([gap], { continued_without_at: "t" }), campaign_concepts: concepts }), P)).toEqual([]);
  });

  it("holds until angles are chosen", () => {
    expect(buildBlockers(conv({ campaign_research: research() }), P).join(" ")).toMatch(/No angles are chosen/);
    expect(buildBlockers(conv({ campaign_research: research(), campaign_concepts: concepts }), P)).toEqual([]);
  });
});

describe("campaign_setup save checks the owner's words", () => {
  const io = { supabase: null, userId: "u", conversationId: "c", conversation: conv({}) };
  const transcript = [{ role: "user", content: "Make a campaign for Blot, $300 a day for trial signups" }];

  it("never saves a budget the owner did not say", async () => {
    const out = await saveSetup({ io, campaign: { productId: P, transcript }, input: { budget_amount: 500, budget_period: "day", goal: "trial signups", goal_quote: "trial signups" } });
    expect(out.not_saved).toContain("budget_amount");
    expect(out.missing).toEqual(["budget"]);
  });

  it("asks for the product before anything else", async () => {
    expect((await saveSetup({ io, campaign: { productId: null, transcript }, input: {} })).error).toBe("needs_product");
  });

  // A budget said before the goal waits on the conversation, so the next save still has it.
  it("keeps a partial setup from an earlier turn", async () => {
    const withDraft = { ...io, conversation: conv({ campaign_setup_intake: { product_id: P, intake: { daily_budget_cents: 30000 } } }) };
    const out = await saveSetup({ io: withDraft, campaign: { productId: P, transcript }, input: {} });
    expect(out.missing).toEqual(["goal"]);
    expect(out.on_file.daily_budget_cents).toBe(30000);
  });

  it("knows what research still needs", () => {
    expect(missingIntake({ daily_budget_cents: 30000 })).toEqual(["goal"]);
    expect(missingIntake({ daily_budget_cents: 30000, goal: "signups" })).toEqual([]);
  });
});

describe("campaign_setup offer", () => {
  it("refuses a discount neither their page nor their messages give", async () => {
    const ctx = { conversation: conv({}), campaignSetup: { productId: P, transcript: [{ role: "user", content: "no promo running" }] } };
    const out = await setupActionTools(ctx).offer.execute({ offer_text: "20% off your first month" });
    expect(out.error).toBe("invented_offer");
  });
});

describe("the campaign tools", () => {
  it("are offered while a campaign is set up, within 18 tools", () => {
    const tools = Object.keys(buildSimpleTools({ building: true, campaignIntent: true }));
    expect(tools).toEqual(expect.arrayContaining(["campaign_setup", "build_campaign"]));
    expect(tools.length).toBeLessThanOrEqual(18);
  });

  // Listed on every turn (step 7): with no setup in progress the build says how to start one.
  it("refuse the build in plain chat, saying how to start one", async () => {
    const out = JSON.parse(await buildSimpleTools({}).build_campaign.execute({ action: "plan" }));
    expect(out).toMatchObject({ error: "not_available_now" });
    expect(out.why).toMatch(/campaign_setup start/);
  });

  it("unlock the build in the same turn a campaign is started", async () => {
    const ctx = {};
    const tools = buildSimpleTools(ctx);
    ctx.building = true;
    expect(String(await tools.build_campaign.execute({ action: "plan" }).catch((e) => e.message))).not.toMatch(/not_available_now/);
  });
});
