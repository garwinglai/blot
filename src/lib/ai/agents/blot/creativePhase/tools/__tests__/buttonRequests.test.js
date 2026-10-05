/**
 * The app's own button sentences are recognised exactly, so a button press can never be taken as
 * the owner's answer (owner call and live test 2026-10-03).
 */
import { describe, it, expect } from "vitest";
import { isButtonRedraw, isButtonWholeAd, isButtonBuild } from "../buttonRequests";
import { regenerateMessage, toggleSelection, WHOLE_KEY, IMAGE_KEY } from "@/components/features/ads/AdCampaign/CampaignDetailPage/CreativesTab/CreativeStagedView/regenerateRequest";
import { buildRedrawPrompt } from "@/components/features/chat/AdRegenerationApprovalCard/redrawPrompt";

describe("the buttons' sentences", () => {
  it("knows every picture request the Regenerate drawer and the redraw button send", () => {
    expect(isButtonRedraw(regenerateMessage(new Set([IMAGE_KEY])))).toBe(true);
    expect(isButtonRedraw(regenerateMessage(new Set([IMAGE_KEY, "headline"]), "carousel"))).toBe(true);
    expect(isButtonRedraw(regenerateMessage(new Set([IMAGE_KEY]), "video"))).toBe(true);
    const whole = regenerateMessage(toggleSelection(new Set(), WHOLE_KEY));
    expect(isButtonRedraw(whole) && isButtonWholeAd(whole)).toBe(true);
    expect(isButtonRedraw(buildRedrawPrompt({ kind: "media", label: "Ad image" }, 2))).toBe(true);
    expect(isButtonRedraw(buildRedrawPrompt({ kind: "media", label: "Carousel images" }, null))).toBe(true);
  });

  it("leaves a lines-only redo, and anything the owner typed, alone", () => {
    expect(isButtonRedraw(regenerateMessage(new Set(["headline"])))).toBe(false);
    expect(isButtonRedraw("regenerate the image but outdoors")).toBe(false);
    expect(isButtonRedraw("leave it to you")).toBe(false);
  });

  it("knows the empty ad's build button, with or without an angle", () => {
    expect(isButtonBuild("Let's build Ad 4.")).toBe(true);
    expect(isButtonBuild("Let's build Ad 4, the Saves time angle.")).toBe(true);
    expect(isButtonBuild("Let's build Ad 4 about saving time")).toBe(false);
  });
});

// The tools' first import is heavy (seconds under a full run), so these get room past the 5s default.
describe("a button turn cannot draw or build (the gate)", { timeout: 30000 }, () => {
  it("propose_ad_regeneration sends Blot to ask first, and lets an answer through", async () => {
    const { createProposeAdRegenerationTool } = await import("../proposeAdRegeneration");
    const tool = (userMessage) => createProposeAdRegenerationTool({ supabase: { from: () => { throw new Error("no database in this test"); } }, userId: "u", creativePhasePlanId: "11111111-1111-4111-8111-111111111111", activeAdIndex: 0, userMessage });
    const whole = JSON.parse(await tool("Regenerate the entire ad, including what it argues. Show me the new version for approval before changing anything.").execute({ regenerate_media: true, fields: ["headline"] }));
    expect(whole).toMatchObject({ error: "ask_first" });
    expect(whole.hint).toMatch(/whole_ad true/);
    const answered = await tool("leave it to you").execute({ regenerate_media: true }).then((r) => JSON.parse(r)).catch(() => ({}));
    expect(answered.error).not.toBe("ask_first");
  });

  it("build_ad_from_idea does too, unless they picked an idea or gave an image", async () => {
    const { createBuildAdFromIdeaTool } = await import("../buildAdFromIdea");
    const out = JSON.parse(await createBuildAdFromIdeaTool({ supabase: {}, userId: "u", userMessage: "Let's build Ad 4." }).execute({}));
    expect(out.error).toBe("ask_first");
  });
});
