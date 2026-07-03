import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

// Mock the LLM layer so the judge's composition logic is tested, not a real call.
vi.mock("@/lib/ai", () => ({ generateObjectWithFallback: vi.fn() }));

import { generateObjectWithFallback } from "@/lib/ai";
import { judgeCreative, isJudgeEnabled } from "../judgeCreative";

const IMG = "https://cdn/ad.png";
const angle = { label: "Won't leak", hook: "Wake up to dry floors", buyer_reason: "fear of ruined hardwood" };

function verdict(over = {}) {
  return {
    object: {
      reasoning: "the product is centered and clean",
      product_faithful: true,
      no_slop: true,
      executes_brief: true,
      copy_ok: true,
      fix_hint: null,
      ...over,
    },
  };
}

describe("judgeCreative — deterministic gate over the LLM's judgments", () => {
  beforeEach(() => vi.clearAllMocks());

  it("passes only when product_faithful AND no_slop AND executes_brief are all true", async () => {
    generateObjectWithFallback.mockResolvedValue(verdict());
    const v = await judgeCreative({ angle, imageUrl: IMG });
    expect(v.pass).toBe(true);
    expect(v.judged).toBe(true);
  });

  it("fails when the product is not faithful (hard gate)", async () => {
    generateObjectWithFallback.mockResolvedValue(verdict({ product_faithful: false, fix_hint: "show the real product upright" }));
    const v = await judgeCreative({ angle, imageUrl: IMG });
    expect(v.pass).toBe(false);
    expect(v.fix_hint).toBe("show the real product upright");
  });

  it("fails on slop even if the product is faithful (hard gate)", async () => {
    generateObjectWithFallback.mockResolvedValue(verdict({ no_slop: false, fix_hint: "drop the garbled text overlay" }));
    const v = await judgeCreative({ angle, imageUrl: IMG });
    expect(v.pass).toBe(false);
  });

  it("does NOT fail on copy_ok alone (copy is editable, advisory only)", async () => {
    generateObjectWithFallback.mockResolvedValue(verdict({ copy_ok: false }));
    const v = await judgeCreative({ angle, imageUrl: IMG });
    expect(v.pass).toBe(true);
  });

  it("fails when off-brief (soft gate still gates the image)", async () => {
    generateObjectWithFallback.mockResolvedValue(verdict({ executes_brief: false }));
    const v = await judgeCreative({ angle, imageUrl: IMG });
    expect(v.pass).toBe(false);
  });

  it("fails OPEN (pass=true, judged=false) when the judge call throws", async () => {
    generateObjectWithFallback.mockRejectedValue(new Error("judge_timeout"));
    const v = await judgeCreative({ angle, imageUrl: IMG });
    expect(v.pass).toBe(true);
    expect(v.judged).toBe(false);
  });

  it("skips (pass=true, judged=false) when there is no image to judge", async () => {
    const v = await judgeCreative({ angle, imageUrl: null });
    expect(v.pass).toBe(true);
    expect(v.judged).toBe(false);
    expect(generateObjectWithFallback).not.toHaveBeenCalled();
  });
});

describe("isJudgeEnabled — default-on kill switch", () => {
  const original = process.env.CREATIVE_JUDGE_ENABLED;
  afterEach(() => {
    if (original === undefined) delete process.env.CREATIVE_JUDGE_ENABLED;
    else process.env.CREATIVE_JUDGE_ENABLED = original;
  });

  it("defaults on when unset", () => {
    delete process.env.CREATIVE_JUDGE_ENABLED;
    expect(isJudgeEnabled()).toBe(true);
  });

  it("only 'false' disables it", () => {
    process.env.CREATIVE_JUDGE_ENABLED = "false";
    expect(isJudgeEnabled()).toBe(false);
    process.env.CREATIVE_JUDGE_ENABLED = "true";
    expect(isJudgeEnabled()).toBe(true);
  });
});
