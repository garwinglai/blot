import { describe, it, expect, vi } from "vitest";
import { tool } from "ai";
import { z } from "zod";
import { mergeTool, shapeOf } from "../mergeTool";
import { onButtonPress } from "../redoAd";
import { asGenerateAd } from "../makeAdsMerged";
import { choiceCard } from "@/lib/ai/shared/chatRuntime/choiceCard";
import { toolStepLabel } from "@/lib/ai/shared/chatRuntime/announceTools";
import { buildSimpleTools } from "@/lib/ai/agents/blot/simple/buildSimpleTools";

const fake = (shape, run) => tool({ description: "x", inputSchema: z.object(shape), execute: vi.fn(run) });

describe("mergeTool", () => {
  const a = fake({ url: z.string() }, async ({ url }) => `read ${url}`);
  const merged = mergeTool({ description: "d", actions: { read: { tool: a }, off: { why: "Needs a campaign." } } });

  it("runs the action's own tool with its own fields", async () => {
    expect(await merged.execute({ action: "read", url: "https://a.b", stray: 1 })).toBe("read https://a.b");
    expect(a.execute.mock.calls[0][0]).toEqual({ url: "https://a.b" });
  });

  it("names a missing field instead of running", async () => {
    const out = JSON.parse(await merged.execute({ action: "read" }));
    expect(out.error).toBe("missing_or_bad_fields");
    expect(out.fix.join(" ")).toMatch(/url/);
  });

  it("says why an action does not apply this turn", async () => {
    expect(JSON.parse(await merged.execute({ action: "off" })).why).toBe("Needs a campaign.");
  });

  it("keeps every action in one flat schema with an action enum", () => {
    const shape = merged.inputSchema.shape;
    expect(shape.action.options).toEqual(["read", "off"]);
    expect(shape.url.isOptional()).toBe(true);
  });

  it("reads the fields through a refine", () => {
    expect(Object.keys(shapeOf(z.object({ a: z.string() }).refine(() => true)))).toEqual(["a"]);
  });
});

describe("cards by what a result returns", () => {
  it("lifts each picker by its own type", () => {
    expect(choiceCard({ prompt_for_choice: "business_address" })).toMatchObject({ type: "business_address" });
    expect(choiceCard({ prompt_for_choice: "pixel_event_map" })).toEqual({ type: "pixel_event_map" });
    expect(choiceCard({ prompt_for_choice: "ad_account_selection", accounts: [1] }).accounts).toEqual([1]);
    expect(choiceCard({ prompt_for_choice: "campaign_selection", campaigns: [1], intent: "pause" })).toMatchObject({ campaigns: [1], intent: "pause" });
  });
});

describe("status lines by action", () => {
  it("says what this call does, then falls back to the tool", () => {
    expect(toolStepLabel("edit_image", false, { action: "upscale" })).toBe("Upscaling your image...");
    expect(toolStepLabel("budget", false, { action: "assess" })).toBe("Working out what a sale can cost you...");
    expect(toolStepLabel("make_ads", false, { target: "x" })).toBe("Designing your ads...");
  });
});

describe("a button press asks first", () => {
  it("turns a bare redraw into the ask, and keeps a real answer", () => {
    const press = "Redraw the ad image for ad 3.";
    expect(onButtonPress({ action: "propose", ad_index: 2 }, press).action).toBe("ask");
    expect(onButtonPress({ action: "propose", owner_said: "warmer" }, press).action).toBe("propose");
    expect(onButtonPress({ action: "propose" }, "make it warmer").action).toBe("propose");
  });
});

describe("make_ads on a campaign in play", () => {
  it("hands generate_ad its angles and the owner's words", () => {
    const out = asGenerateAd({ ads: [{ angle: "busy founders", words: "Ads by 8am" }] }, "make one");
    expect(out.angles).toEqual(['busy founders The words on the image: "Ads by 8am".']);
    expect(out.owner_said).toBe("make one");
  });

  it("sends an ad the owner described as their picture, with no angle", () => {
    const out = asGenerateAd({ ads: [{ angle: "theirs", picture: "a split screen", exact: true }], owner_said: "q" });
    expect(out.angles).toEqual([]);
    expect(out.picture).toBe("a split screen");
  });
});

// Anthropic and OpenAI: few distinct tools (OpenAI: under 20). The chat was handed up to 56.
describe("no turn gets more than 18 tools", () => {
  const plan = { plan: { objective: "OUTCOME_LEADS" }, planId: "p", metaAccessToken: "t", adAccountId: "a" };
  const surfaces = {
    plain: {},
    planOpen: plan,
    liveCampaign: { ...plan, hasCampaignContext: true, focusRecommendationId: "r", conversation: { metadata: { notification_context: { notification_id: "n" } } } },
    buildStep: { building: true, campaignIntent: true },
  };
  for (const [name, ctx] of Object.entries(surfaces)) {
    it(name, () => expect(Object.keys(buildSimpleTools(ctx)).length).toBeLessThanOrEqual(18));
  }
  it("an ad open on a draft", () => {
    const tools = Object.keys(buildSimpleTools({ creativePhase: true, creativePhasePlanId: "p", situation: "draft", hasCampaignContext: true }));
    expect(tools).toEqual(expect.arrayContaining(["redo_ad", "edit_plan", "make_ads"]));
    expect(tools).not.toContain("change_campaign");
    expect(tools.length).toBeLessThanOrEqual(18);
  });
});
