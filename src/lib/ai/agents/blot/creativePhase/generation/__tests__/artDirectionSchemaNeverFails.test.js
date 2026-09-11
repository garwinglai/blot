import { describe, it, expect } from "vitest";
import { artDirectionSchema } from "../artDirectAd";
import { FINISH_IDS } from "@/lib/ads/creative/finish";

/**
 * ⚠️ THE CONTRACT: THIS SCHEMA MUST NEVER REJECT A STRUCTURALLY VALID ANSWER.
 *
 * Live 2026-09-11, conversation fe21f5f8: the third of three shots came back
 * `draft_failed` and the owner was told "Ad 3 failed to draft". The router already
 * repairs malformed JSON and advances to the next model on a schema miss, and
 * artDirectAd retries the whole call on top — none of which helps when every attempt is
 * handed the same unsatisfiable contract.
 *
 * Length and menu membership are POLICY and are enforced in code after parsing, where
 * one character over is a trim rather than a lost ad. This file exists so that nobody
 * re-adds a `.max()`, a `.min()` or an enum to the schema without a failing test.
 */
describe("the art direction schema accepts anything shaped right", () => {
  const valid = (over = {}) => artDirectionSchema.safeParse({
    evidence: "the jacket worn on a freezing street outside a studio",
    image_prompt: "A charcoal field, the jacket centred, catalogue light, headline low-left.",
    ...over,
  });

  it("accepts a normal answer", () => {
    expect(valid().success).toBe(true);
  });

  it("does not reject an over-long evidence line", () => {
    // 400 was the ceiling, and it tripped on three of four profiles once the describe
    // started asking for a THING rather than a category.
    expect(valid({ evidence: "x".repeat(900) }).success).toBe(true);
  });

  it("does not reject an over-long image prompt", () => {
    expect(valid({ image_prompt: "x".repeat(4000) }).success).toBe(true);
  });

  it("does not reject a SHORT image prompt", () => {
    // There was a min(40). A terse but usable prompt failed the whole object.
    expect(valid({ image_prompt: "Jacket on charcoal." }).success).toBe(true);
  });

  it("does not reject an off-menu finish", () => {
    // It was an enum. Its own comment said an unrecognised value "simply does not
    // record" — it just said so in the one place that lost the entire ad instead.
    expect(valid({ finish: "soft window light, slightly overexposed" }).success).toBe(true);
  });

  it("does not reject long optional hints", () => {
    expect(valid({
      direction_summary: "y".repeat(800),
      type_setting: "caps, wide and heavy, set across three lines with a rule beneath",
      motion: "z".repeat(900),
    }).success).toBe(true);
  });

  it("still requires the two fields the ad cannot be built without", () => {
    expect(artDirectionSchema.safeParse({ image_prompt: "A charcoal field." }).success).toBe(false);
    expect(artDirectionSchema.safeParse({ evidence: "the jacket" }).success).toBe(false);
  });

  it("still rejects the wrong TYPE, which is what a schema is for", () => {
    expect(valid({ image_prompt: 42 }).success).toBe(false);
    expect(valid({ evidence: { a: 1 } }).success).toBe(false);
  });

  it("the finish menu is still a real menu, enforced after parsing", () => {
    // Guards the other half: the ids have to exist for knownFinish to match them.
    expect(Array.isArray(FINISH_IDS)).toBe(true);
    expect(FINISH_IDS.length).toBeGreaterThan(0);
    expect(FINISH_IDS.every((f) => typeof f === "string" && f === f.toLowerCase())).toBe(true);
  });
});
