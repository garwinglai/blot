import { describe, it, expect } from "vitest";
import { buildIntakeConversationPrompt } from "@/lib/ai/agents/blot/intakeConversation/systemPrompt";
import { renderNextTopicBlock, resolveFieldLabel } from "@/lib/ai/agents/blot/intakeConversation/nextTopicBlocks";

describe("lead_value prompt wiring", () => {
  const ctx = { business: { name: "Northwind Tax", industry: "professional_services", products: [] } };
  const draft = { user_inputs: { campaign_mode: "lead_gen" } };

  it("resolves a human label", () => {
    expect(resolveFieldLabel("lead_value")).toBe("Lead value");
  });

  it("renders a lead-economics NEXT TOPIC block", () => {
    const block = renderNextTopicBlock("lead_value", { workingDraft: draft, contextSnapshot: ctx });
    expect(block).toContain("[NEXT TOPIC: Lead value]");
    expect(block).toContain("lead-gen");
    expect(block).toMatch(/close rate/i);
  });

  it("plan_start prompt leads into lead economics for a lead-gen business", () => {
    const p = buildIntakeConversationPrompt({ workingDraft: draft, contextSnapshot: ctx, nextField: "lead_value", mode: "plan_start" });
    expect(p).toContain("[NEXT TOPIC: Lead value]");
    expect(p).toMatch(/lead-gen|lead campaign/i);
    expect(p).not.toContain("product picker card");
  });
});
