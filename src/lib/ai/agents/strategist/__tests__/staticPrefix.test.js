import { describe, it, expect } from "vitest";
import { buildStrategistPromptParts } from "../systemPrompt";

// Anthropic prompt-cache contract:
// staticPrefix = buildRoleBlock() + META_BEST_PRACTICES_BLOCK + buildOutputFormatBlock
// A 1-byte drift invalidates the warm cache for every active conversation
// (~24h to re-warm, 5-10x token cost on cold reads). The snapshot freezes
// the bytes; any change here must be a conscious decision.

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
  it("staticPrefix is byte-identical", () => {
    const { staticPrefix } = buildStrategistPromptParts(STUB_ARGS);
    expect(staticPrefix).toMatchSnapshot();
  });
});
