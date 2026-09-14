import { describe, it, expect } from "vitest";
import { resolveShotMenu, renderShotMenuBlock } from "../shotMenu";
import { ALL_REGISTER_NAMES } from "@/lib/ai/agents/blot/creativePhase/generation/businessTypeRegisters";

/**
 * ⚠️ `register`'s schema offers 28 bare labels pooled from all four business
 * types, with no descriptions and no mark of which belong to this advertiser.
 * Without a menu scoped to the business and carrying its own guidance, a shot
 * like `conversation` — "Strong when the product IS a conversation" — never
 * gets picked because the model never sees why it fits.
 */
const blot = {
  industry: "Technology & SaaS",
  business_description: "AI media buyer that runs your Meta ads by chat",
};

describe("resolveShotMenu", () => {
  it("reads the business type off industry AND description", () => {
    expect(resolveShotMenu({ brandKit: blot }).businessType).toBe("saas");
    // The ladder that stops a florist filed under "Professional Services" being SaaS.
    expect(resolveShotMenu({
      brandKit: { industry: "Professional Services", business_description: "wedding florist" },
    }).businessType).toBe("local_service");
  });

  it("offers this business's menu, not the pooled union", () => {
    const { available } = resolveShotMenu({ brandKit: blot });
    expect(available.length).toBeGreaterThan(0);
    expect(available.length).toBeLessThan(ALL_REGISTER_NAMES.length);
    expect(available.map((r) => r.name)).toContain("conversation");
    // "the person" is the local-service menu's shot and must not leak in.
    expect(available.map((r) => r.name)).not.toContain("the person");
  });

  it("carries each shot's guidance, which is the whole point", () => {
    const { available } = resolveShotMenu({ brandKit: blot });
    const convo = available.find((r) => r.name === "conversation");
    expect(convo.guidance).toMatch(/product IS a conversation/i);
    expect(available.every((r) => r.guidance.length > 0)).toBe(true);
  });

  // ⚠️ Shown, not hidden. Dropping a gated shot silently is why nobody ever learns it
  // exists, and the ask is what turns missing evidence into something Blot can fix.
  it("names a gated shot and what it needs, rather than hiding it", () => {
    const { available, unavailable } = resolveShotMenu({
      brandKit: blot, allowPersonIdentity: false,
    });
    expect(available.map((r) => r.name)).not.toContain("founder / talking head");
    expect(unavailable).toEqual([
      { name: "founder / talking head", needs: expect.stringMatching(/photo of a real person/i) },
    ]);
  });

  it("gates nothing when the evidence is all there", () => {
    expect(resolveShotMenu({ brandKit: blot }).unavailable).toEqual([]);
  });

  it("still answers for a business with no brand kit at all", () => {
    const menu = resolveShotMenu({});
    expect(menu.available.length).toBeGreaterThan(0);
  });
});

describe("renderShotMenuBlock", () => {
  it("renders the shots with their guidance attached", () => {
    const block = renderShotMenuBlock(resolveShotMenu({ brandKit: blot }));
    expect(block).toContain("[SHOT MENU — WHAT THIS BUSINESS CAN SHOW]");
    expect(block).toMatch(/- conversation — .*product IS a conversation/i);
  });

  it("frames a gated shot as a question to ask, not a closed door", () => {
    const block = renderShotMenuBlock(resolveShotMenu({ brandKit: blot, allowPersonIdentity: false }));
    expect(block).toMatch(/ASK the owner/i);
    expect(block).toMatch(/founder \/ talking head — needs/);
  });

  it("says why to spread the set without ranking the menu for the model", () => {
    const block = renderShotMenuBlock(resolveShotMenu({ brandKit: blot }));
    expect(block).toMatch(/testing one idea three times/i);
    // A "best first" order here would be a playbook; the judgement is the model's.
    expect(block).not.toMatch(/best (shot|choice|option)|use this first|preferred/i);
  });

  // Every sibling prompt block is pushed behind `if (block)`, so the empty case has
  // to be a falsy string rather than a header with nothing under it.
  it("returns an empty string when there is nothing to offer", () => {
    expect(renderShotMenuBlock(null)).toBe("");
    expect(renderShotMenuBlock({ available: [], unavailable: [] })).toBe("");
  });
});
