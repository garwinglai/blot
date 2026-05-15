import { describe, it, expect, vi, beforeEach } from "vitest";

const generateMock = vi.fn();
vi.mock("../../core", () => ({
  generateObjectWithFallback: (...args) => generateMock(...args),
}));

import {
  classifyTurn,
  routesToStrategist,
  deriveStrategistMode,
  INTENTS,
} from "../classifyTurn";

beforeEach(() => generateMock.mockReset());

// ── Fast-paths (no LLM call) ─────────────────────────────────────────────

describe("classifyTurn fast-paths", () => {
  it("greeting → off_topic", async () => {
    const result = await classifyTurn({ content: "hi" });
    expect(result.intent).toBe("off_topic");
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("ack → off_topic", async () => {
    const result = await classifyTurn({ content: "thanks" });
    expect(result.intent).toBe("off_topic");
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("'what is Blot' → off_topic + needs_help_response", async () => {
    const result = await classifyTurn({ content: "what is blot" });
    expect(result.intent).toBe("off_topic");
    expect(result.needs_help_response).toBe(true);
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("resume signal → resume_planning", async () => {
    const result = await classifyTurn({ content: "ok continue" });
    expect(result.intent).toBe("resume_planning");
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("resume signal variant 'back to the plan'", async () => {
    const result = await classifyTurn({ content: "back to the plan" });
    expect(result.intent).toBe("resume_planning");
  });
});

// ── Metadata overrides ────────────────────────────────────────────────────

describe("classifyTurn metadata overrides", () => {
  it("intakeBulkAnswers → plan_action (no LLM)", async () => {
    const result = await classifyTurn({
      content: "anything at all",
      metadata: { intakeBulkAnswers: { foo: "bar" } },
    });
    expect(result.intent).toBe("plan_action");
    expect(generateMock).not.toHaveBeenCalled();
  });

  it("intakeDeferredAnswers → plan_action (no LLM)", async () => {
    const result = await classifyTurn({
      content: "ok",
      metadata: { intakeDeferredAnswers: ["thing"] },
    });
    expect(result.intent).toBe("plan_action");
  });

  it("campaign_id → analyze (no LLM)", async () => {
    const result = await classifyTurn({
      content: "what does this mean?",
      metadata: { campaign_id: "abc-123" },
    });
    expect(result.intent).toBe("analyze");
    expect(generateMock).not.toHaveBeenCalled();
  });
});

// ── LLM-backed classifications ───────────────────────────────────────────

describe("classifyTurn LLM path", () => {
  it("forwards working_draft context hint into the prompt", async () => {
    generateMock.mockResolvedValueOnce({
      object: { intent: "plan_question", knowledge_topics: [], needs_web_search: false, needs_help_response: false },
    });
    await classifyTurn({
      content: "why are we using $50/day?",
      metadata: { has_working_draft: true },
    });
    const { prompt } = generateMock.mock.calls[0][1];
    expect(prompt).toMatch(/working_draft in progress/i);
  });

  it("returns whatever the model says (campaign_creation case)", async () => {
    generateMock.mockResolvedValueOnce({
      object: { intent: "campaign_creation", knowledge_topics: [], needs_web_search: false, needs_help_response: false },
    });
    const result = await classifyTurn({ content: "let's run ads for the snowboard" });
    expect(result.intent).toBe("campaign_creation");
  });

  it("returns whatever the model says (consultative case)", async () => {
    generateMock.mockResolvedValueOnce({
      object: { intent: "consultative_question", knowledge_topics: [], needs_web_search: false, needs_help_response: false },
    });
    const result = await classifyTurn({ content: "what budget should I spend on Meta?" });
    expect(result.intent).toBe("consultative_question");
  });

  it("falls back to plan_action on LLM error", async () => {
    generateMock.mockRejectedValueOnce(new Error("rate limit"));
    const result = await classifyTurn({ content: "anything" });
    expect(result.intent).toBe("plan_action");
    expect(result.knowledge_topics).toEqual([]);
  });

  it("calls the fast tier (Haiku) — not chat tier", async () => {
    generateMock.mockResolvedValueOnce({
      object: { intent: "educational", knowledge_topics: ["education"], needs_web_search: false, needs_help_response: false },
    });
    await classifyTurn({ content: "what's CTR mean?" });
    expect(generateMock.mock.calls[0][0]).toBe("fast");
  });

  it("includes Path A signals (knowledge_topics, needs_web_search) for analyze", async () => {
    generateMock.mockResolvedValueOnce({
      object: {
        intent: "analyze",
        knowledge_topics: ["budget_strategy"],
        needs_web_search: false,
        needs_help_response: false,
      },
    });
    const result = await classifyTurn({ content: "how's my campaign doing?" });
    expect(result.intent).toBe("analyze");
    expect(result.knowledge_topics).toEqual(["budget_strategy"]);
  });
});

// ── routesToStrategist ───────────────────────────────────────────────────

describe("routesToStrategist", () => {
  it("strategist-bound intents always route to strategist", () => {
    for (const intent of ["campaign_creation", "plan_action", "plan_question", "consultative_question", "resume_planning"]) {
      expect(routesToStrategist(intent)).toBe(true);
      expect(routesToStrategist(intent, { hasWorkingDraft: true })).toBe(true);
    }
  });

  it("educational routes to strategist only when working_draft exists", () => {
    expect(routesToStrategist("educational")).toBe(false);
    expect(routesToStrategist("educational", { hasWorkingDraft: true })).toBe(true);
  });

  it("analyze + off_topic always route to Path A", () => {
    expect(routesToStrategist("analyze")).toBe(false);
    expect(routesToStrategist("analyze", { hasWorkingDraft: true })).toBe(false);
    expect(routesToStrategist("off_topic")).toBe(false);
    expect(routesToStrategist("off_topic", { hasWorkingDraft: true })).toBe(false);
  });
});

// ── deriveStrategistMode ─────────────────────────────────────────────────

describe("deriveStrategistMode", () => {
  it("with working_draft → resume regardless of intent", () => {
    expect(deriveStrategistMode("campaign_creation", { hasWorkingDraft: true })).toBe("resume");
    expect(deriveStrategistMode("consultative_question", { hasWorkingDraft: true })).toBe("resume");
    expect(deriveStrategistMode("plan_action", { hasWorkingDraft: true })).toBe("resume");
  });

  it("no working_draft, consultative_question → advisor", () => {
    expect(deriveStrategistMode("consultative_question")).toBe("advisor");
  });

  it("no working_draft, educational → advisor", () => {
    expect(deriveStrategistMode("educational")).toBe("advisor");
  });

  it("no working_draft, campaign_creation → gather", () => {
    expect(deriveStrategistMode("campaign_creation")).toBe("gather");
  });
});

// ── Vocabulary export ────────────────────────────────────────────────────

describe("INTENTS vocabulary export", () => {
  it("has all 8 intents", () => {
    expect(INTENTS).toHaveLength(8);
    expect(INTENTS).toEqual(expect.arrayContaining([
      "campaign_creation", "plan_action", "plan_question",
      "consultative_question", "educational", "analyze",
      "off_topic", "resume_planning",
    ]));
  });
});
