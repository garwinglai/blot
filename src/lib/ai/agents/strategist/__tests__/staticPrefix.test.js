import { describe, it, expect, afterEach } from "vitest";
import { buildStrategistPromptParts } from "../systemPrompt";

// Anthropic prompt-cache contract:
// staticPrefix = buildRoleBlock() + META_BEST_PRACTICES_BLOCK + buildOutputFormatBlock(Thin)?
// A 1-byte drift invalidates the warm cache for every active conversation
// (~24h to re-warm, 5-10x token cost on cold reads). This snapshot freezes
// the bytes pre-refactor; any change here must be a conscious decision.

const STUB_ARGS = {
  context: { context_snapshot: null, working_draft: null },
  mode: "converse",
  intent: "plan_action",
  phase: "gather",
  gaps: null,
  userMessage: "",
  mentions: null,
  shouldEmitIntroSummary: false,
  planAlreadyEmitted: false,
};

describe("strategist staticPrefix — Anthropic prompt-cache contract", () => {
  const originalThinEnv = process.env.STRATEGIST_PROMPT_THIN;

  afterEach(() => {
    if (originalThinEnv === undefined) delete process.env.STRATEGIST_PROMPT_THIN;
    else process.env.STRATEGIST_PROMPT_THIN = originalThinEnv;
  });

  it("legacy variant: staticPrefix is byte-identical", () => {
    delete process.env.STRATEGIST_PROMPT_THIN;
    const { staticPrefix } = buildStrategistPromptParts(STUB_ARGS);
    expect(staticPrefix).toMatchSnapshot();
  });

  it("thin variant: staticPrefix is byte-identical", () => {
    process.env.STRATEGIST_PROMPT_THIN = "true";
    const { staticPrefix } = buildStrategistPromptParts(STUB_ARGS);
    expect(staticPrefix).toMatchSnapshot();
  });
});
