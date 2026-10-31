import { describe, it, expect, afterEach } from "vitest";
import { buildSimplePrompt, buildSimplePromptParts } from "../buildSimplePrompt";

// The prompt's static instructions already reference "[ACTIVE PRODUCT]", so we
// assert on the RENDERED block's unique content (the id line + its header phrase),
// not the bare tag.
const HEADER = "product in focus for this conversation";

describe("buildSimplePrompt — [ACTIVE PRODUCT] block", () => {
  it("renders the active product's id + title so a product tagged earlier carries forward", () => {
    const out = buildSimplePrompt({
      activeProduct: { id: "11111111-1111-1111-1111-111111111111", title: "Ellie Pad" },
    });
    expect(out).toContain(HEADER);
    expect(out).toContain("Ellie Pad (11111111-1111-1111-1111-111111111111)");
  });

  it("renders the id even when the title is unknown", () => {
    const out = buildSimplePrompt({
      activeProduct: { id: "22222222-2222-2222-2222-222222222222", title: null },
    });
    expect(out).toContain(HEADER);
    expect(out).toContain("(22222222-2222-2222-2222-222222222222)");
  });

  it("omits the rendered block when there is no active product", () => {
    const out = buildSimplePrompt({ activeProduct: null });
    expect(out).not.toContain(HEADER);
  });
});

describe("buildSimplePrompt — [ADDING AN AD SET] block", () => {
  it("includes the strategist flow + shared gather guidance when a plan is in scope", () => {
    const out = buildSimplePrompt({ plan: { objective: "OUTCOME_SALES" } });
    expect(out).toContain("[ADDING AN AD SET");
    // The shared creative-gather guidance is embedded (not duplicated).
    expect(out).toContain("[GATHERING THE ADS' CREATIVE");
    expect(out).toContain("ALWAYS ASK ABOUT THEIR CREATIVES");
  });

  // The angle and the creative are separate turns. Collapsed into one, Blot
  // opens with "let's lock the angle and build, do you have an image?" — which
  // skips the angle conversation and asks for images before the user knows what
  // the ad argues. The step split is what prevents that, so assert it survives.
  it("keeps the angle step and the creative step sequenced", () => {
    const out = buildSimplePrompt({ plan: { objective: "OUTCOME_SALES" } });
    expect(out).toContain("STEP 1 — SETTLE THE ANGLE");
    expect(out).toContain("STEP 2 — GATHER THE CREATIVE");
    expect(out).toContain("NEVER share a message");
    expect(out.indexOf("STEP 1 — SETTLE THE ANGLE")).toBeLessThan(
      out.indexOf("STEP 2 — GATHER THE CREATIVE"),
    );
  });

  it("omits the block on analyze turns (that route manages a live campaign, not plan edits)", () => {
    const out = buildSimplePrompt({ plan: { objective: "OUTCOME_SALES" }, mode: "analyze" });
    expect(out).not.toContain("[ADDING AN AD SET");
  });

  it("omits the block when there is no plan in scope", () => {
    const out = buildSimplePrompt({ plan: null });
    expect(out).not.toContain("[ADDING AN AD SET");
  });
});

describe("buildSimplePrompt — [INSTANT FORM] block", () => {
  it("prompts to create a form for a leads plan set to Instant Form", () => {
    const out = buildSimplePrompt({ plan: { objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM" } });
    expect(out).toContain("[INSTANT FORM]");
    expect(out).toContain("privacy policy URL");
    expect(out).toContain("meta_setup with action lead_form");
  });

  it("switches to the set-up message once the form spec has a privacy policy", () => {
    const out = buildSimplePrompt({
      plan: {
        objective: "OUTCOME_LEADS", lead_conversion_location: "INSTANT_FORM",
        lead_form_spec: { name: "Demo", privacyPolicyUrl: "https://example.com/privacy" },
      },
    });
    expect(out).toContain("has its Instant Form set up");
    expect(out).toContain("Demo");
  });

  it("omits the block for website leads and non-leads plans", () => {
    expect(buildSimplePrompt({ plan: { objective: "OUTCOME_LEADS", lead_conversion_location: "WEBSITE" } })).not.toContain("[INSTANT FORM]");
    expect(buildSimplePrompt({ plan: { objective: "OUTCOME_SALES" } })).not.toContain("[INSTANT FORM]");
    expect(buildSimplePrompt({ plan: null })).not.toContain("[INSTANT FORM]");
  });
});

describe("buildSimplePrompt — [SHARED IMAGES] block", () => {
  const AD_ID = "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
  const RAW_ID = "bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";

  it("surfaces a finished ad's real angle so the ad's angle can follow the image", () => {
    const out = buildSimplePrompt({
      sharedImages: [
        { asset_id: AD_ID, ad_ready: true, depicts: "a pile of disposable pads vs one reusable", leads_with: "cost vs disposables" },
      ],
    });
    expect(out).toContain("[SHARED IMAGES]");
    expect(out).toContain(AD_ID);
    expect(out).toContain("FINISHED AD");
    expect(out).toContain("cost vs disposables");
    expect(out).toMatch(/An ad built on a finished ad argues what that ad argues/);
  });

  it("marks a raw image as build-around (seed / like_this), not a finished ad", () => {
    const out = buildSimplePrompt({
      sharedImages: [{ asset_id: RAW_ID, ad_ready: false, image_kind: "lifestyle", depicts: "product on a shelf" }],
    });
    expect(out).toContain(RAW_ID);
    expect(out).toContain("raw image");
    expect(out).not.toContain("FINISHED AD");
  });

  it("lets the owner run a plain photo as it is, and decides by whether a new picture is wanted", () => {
    const out = buildSimplePrompt({
      sharedImages: [{ asset_id: RAW_ID, ad_ready: false, image_kind: "lifestyle", depicts: "the bed in a bright room" }],
    });
    expect(out).toMatch(/run as it is if the owner asks/);
    expect(out).toMatch(/does a new picture get made/);
    expect(out).toMatch(/owner_asset with its asset id/);
  });

  it("omits the injected vision block when no images were shared", () => {
    // The static build guidance references "[SHARED IMAGES]" by name, so assert on
    // the injected block's own content (its header sentence) — that only appears
    // when images were actually shared and described.
    const SENTINEL = "What the owner shared this conversation";
    expect(buildSimplePrompt({ sharedImages: [] })).not.toContain(SENTINEL);
    expect(buildSimplePrompt({})).not.toContain(SENTINEL);
  });
});

describe("buildSimplePrompt — format is not hard-gated", () => {
  it("does not force a prose-only reply after the plan (brevity is a content rule)", () => {
    const out = buildSimplePrompt({});
    expect(out).not.toContain("write ONE short paragraph");
  });
});

describe("buildSimplePrompt — load-bearing judgment", () => {
  it("opens with Blot's one prompt, tools first and one reply", () => {
    expect(buildSimplePrompt({})).toContain("Call the tools you need first, then write one reply");
  });

  it("keeps stating the call and grounding every figure, campaign or not", () => {
    expect(buildSimplePrompt({})).toContain("say so plainly, put their number and yours side by side");
    expect(buildSimplePrompt({})).toContain("Every figure you state comes from a tool result");
    expect(buildSimplePrompt({ campaignIntent: true })).toMatch(/Every figure comes from \[RESEARCH\], \[STRATEGY\] or a tool result/);
  });

  // The guidance two plan flows share rode twice before, once inside each (step 2, 2026-10-31).
  it("carries the ads guidance once on a plan turn", () => {
    const prompt = buildSimplePrompt({ plan: { objective: "OUTCOME_SALES" } });
    expect(prompt.split("[GATHERING THE ADS' CREATIVE — how you work").length - 1).toBe(1);
  });
});

/**
 * The split and the joined string are two renderings of ONE prompt.
 *
 * ⚠️ THIS IS A DROPPED-PIECE GUARD, AND THE PIECE IT WAS WRITTEN FOR WAS DROPPED THE DAY
 * IT WAS ADDED. `buildSimplePrompt` destructured `{ stable, volatile }`; when `convStable`
 * was split out for its own cache breakpoint, the joined string silently lost the brand
 * kit, the active product, the shared images and the shot menu. Nothing threw — the
 * uncached path and every retry stream just answered with less context than the turn they
 * were retrying. Asserting on named keys would have missed it for the same reason the
 * bug happened, so this reads whatever pieces the split actually returns.
 */
describe("buildSimplePrompt — the joined string carries every piece of the split", () => {
  const ARGS = {
    businessContext: "UNIQUE_BUSINESS_CONTEXT_MARKER",
    activeProduct: { id: "33333333-3333-3333-3333-333333333333", title: "Marker Product" },
    knowledgeBlocks: "UNIQUE_KNOWLEDGE_MARKER",
    mentions: { products: [{ id: "44444444-4444-4444-4444-444444444444", title: "Tagged" }] },
  };

  it("contains every non-empty piece buildSimplePromptParts produced", () => {
    const parts = buildSimplePromptParts(ARGS);
    const joined = buildSimplePrompt(ARGS);
    const pieces = Object.entries(parts).filter(([, v]) => typeof v === "string" && v.trim());
    // Guards the guard: if the split ever returns one piece, this proves nothing.
    expect(pieces.length).toBeGreaterThanOrEqual(3);
    for (const [name, text] of pieces) {
      expect(joined, `piece "${name}" is missing from the joined prompt`).toContain(text);
    }
  });

  it("orders the pieces stable → convStable → volatile, matching what the stream sends", () => {
    const { stable, convStable, volatile } = buildSimplePromptParts(ARGS);
    const joined = buildSimplePrompt(ARGS);
    expect(joined.indexOf(stable)).toBeLessThan(joined.indexOf(convStable));
    expect(joined.indexOf(convStable)).toBeLessThan(joined.indexOf(volatile));
  });

  it("keeps this turn's directives out of the conversation-cached piece", () => {
    const { convStable, volatile } = buildSimplePromptParts(ARGS);
    // A per-turn block cached as conversation-stable invalidates its own breakpoint AND
    // the conversation's on every turn — the bug this split exists to end.
    expect(convStable).not.toContain("UNIQUE_KNOWLEDGE_MARKER");
    expect(volatile).toContain("UNIQUE_KNOWLEDGE_MARKER");
    expect(convStable).toContain("UNIQUE_BUSINESS_CONTEXT_MARKER");
  });
});
