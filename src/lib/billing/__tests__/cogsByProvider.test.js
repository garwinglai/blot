import { describe, it, expect } from "vitest";
import { billingProviderFor, rollUpCogs } from "../cogsByProvider";
import { MODELS } from "@/lib/ai/core/modelRegistry";
import { IMAGE_GEN_MODELS, REEL_MODELS } from "@/services/fal/models";

describe("attributing a ledger row to whoever invoices us", () => {
  // The reconciliation only works if our columns match the bills we can actually
  // pull. GPT-5.2 is OpenAI's model but OpenRouter is who charges us, so it has
  // to land in the OpenRouter column or that diff will never reconcile.
  it("bills OpenAI-branded models to OpenRouter, because that is who charges us", () => {
    expect(MODELS["gpt-5.2"].provider).toBe("OpenAI");
    expect(billingProviderFor("gpt-5.2")).toBe("OpenRouter");
  });

  it("attributes every registered chat model", () => {
    for (const key of Object.keys(MODELS)) {
      expect(billingProviderFor(key), key).not.toBe("Unknown");
    }
  });

  it("attributes every image and video slug to Fal", () => {
    for (const m of [...Object.values(IMAGE_GEN_MODELS), ...Object.values(REEL_MODELS)]) {
      expect(billingProviderFor(m.slug), m.label).toBe("Fal");
    }
  });

  // Surfacing an unattributed cost beats silently dropping it — a row we cannot
  // place is exactly the kind of spend worth chasing.
  it("buckets anything unrecognizable as Unknown rather than discarding it", () => {
    expect(billingProviderFor("some-retired-model")).toBe("Unknown");
    expect(billingProviderFor(null)).toBe("Unknown");
    expect(billingProviderFor("")).toBe("Unknown");
  });
});

describe("rolling the ledger up by month", () => {
  const rows = [
    { created_at: "2026-08-02T10:00:00Z", model: "claude-opus", est_cost_usd: 0.5 },
    { created_at: "2026-08-15T10:00:00Z", model: "claude-sonnet", est_cost_usd: 0.25 },
    { created_at: "2026-08-20T10:00:00Z", model: "fal-ai/veo3.1/image-to-video", est_cost_usd: 2 },
    { created_at: "2026-07-11T10:00:00Z", model: "claude-opus", est_cost_usd: 1 },
  ];

  it("groups by month and by biller", () => {
    const { months } = rollUpCogs(rows);
    const aug = months.find((m) => m.month === "2026-08");
    expect(aug.byProvider.Anthropic.cost).toBeCloseTo(0.75, 6);
    expect(aug.byProvider.Anthropic.calls).toBe(2);
    expect(aug.byProvider.Fal.cost).toBeCloseTo(2, 6);
    expect(aug.total).toBeCloseTo(2.75, 6);
  });

  it("puts the newest month first, since that is the one being checked", () => {
    expect(rollUpCogs(rows).months.map((m) => m.month)).toEqual(["2026-08", "2026-07"]);
  });

  // A big estimated share is the first explanation to reach for when our number
  // and the invoice disagree, so it has to be visible separately.
  it("tracks how much of a total came from estimates rather than real usage", () => {
    const { months } = rollUpCogs([
      { created_at: "2026-08-01T00:00:00Z", model: "claude-sonnet", est_cost_usd: 1, metadata: { measured: true } },
      { created_at: "2026-08-01T00:00:00Z", model: "claude-sonnet", est_cost_usd: 3, metadata: { measured: false } },
    ]);
    const a = months[0].byProvider.Anthropic;
    expect(a.cost).toBeCloseTo(4, 6);
    expect(a.estimatedCost).toBeCloseTo(3, 6);
    expect(a.estimatedCalls).toBe(1);
  });

  it("totals to the same number however it is sliced", () => {
    const { months, grandTotal } = rollUpCogs(rows);
    const summed = months.flatMap((m) => Object.values(m.byProvider)).reduce((t, p) => t + p.cost, 0);
    expect(summed).toBeCloseTo(grandTotal, 6);
    expect(grandTotal).toBeCloseTo(3.75, 6);
  });

  it("handles an empty ledger", () => {
    expect(rollUpCogs([])).toEqual({ months: [], providers: [], grandTotal: 0 });
    expect(rollUpCogs().grandTotal).toBe(0);
  });
});
