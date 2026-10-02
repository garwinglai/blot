import { describe, it, expect, vi, beforeEach } from "vitest";

const reply = { object: null };
vi.mock("@/lib/ai/core/router", () => ({ generateObjectWithFallback: vi.fn(async () => reply) }));

const { improveProfileField } = await import("../improveProfileField");
const { improveOffLimits } = await import("../improveOffLimits");

describe("improveProfileField", () => {
  beforeEach(() => { reply.object = null; });

  it("may use a figure from the owner's own Business Context", async () => {
    reply.object = { text: "Roof repair in Austin, rated 4.8 by homeowners", note: "" };
    const out = await improveProfileField({ field: "business_description", text: "we fix roofs in austin", facts: [{ text: "4.8 stars on Google" }] });
    expect(out.text).toBe("Roof repair in Austin, rated 4.8 by homeowners");
  });

  it("keeps the owner's words when the rewrite invents a figure", async () => {
    reply.object = { text: "Roof repair for 500+ Austin homes", note: "" };
    const out = await improveProfileField({ field: "business_description", text: "we fix roofs in austin" });
    expect(out.text).toBe("we fix roofs in austin");
    expect(out.note).toMatch(/number/);
  });

  it("takes out semicolons and em dashes", async () => {
    reply.object = { text: "Homeowners with older roofs; usually after a storm — and before selling", note: "" };
    const out = await improveProfileField({ field: "target_audience", text: "homeowners" });
    expect(out.text).not.toMatch(/[;—]/);
  });
});

describe("improveOffLimits", () => {
  beforeEach(() => { reply.object = null; });

  it("never invents a reason the owner did not give", async () => {
    reply.object = { topic: "Weight loss claims", reason: "Meta rejects these", note: "" };
    const out = await improveOffLimits({ topic: "nothing about weight", reason: "" });
    expect(out).toEqual({ topic: "Weight loss claims", reason: "", note: null });
  });

  it("keeps a reason the owner gave, tidied", async () => {
    reply.object = { topic: "Prices or discounts", reason: "Every job is quoted in person.", note: "" };
    const out = await improveOffLimits({ topic: "pricing", reason: "we quote every job in person" });
    expect(out.reason).toBe("Every job is quoted in person.");
  });
});
