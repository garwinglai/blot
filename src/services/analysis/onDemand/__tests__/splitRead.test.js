import { describe, it, expect } from "vitest";
import { splitRead, AnalysisSchema } from "../reason";

/**
 * The report shows a one-line verdict above the written read. It used to be its OWN schema
 * field, declared above `body` — and because the grammar-compiled output path emits keys in
 * schema order, the model wrote that verdict BEFORE the analysis meant to justify it. On
 * 2026-08-26 a live read went out whose headline said the owner "paused it at the right time"
 * over a body concluding she had paused before spending enough to learn anything. Both were the
 * model's own words about the same decision, written minutes apart.
 *
 * The fix is structural, not a prompt plea: there is now ONE composition. The model writes the
 * body, its opening paragraph IS the verdict, and splitRead lifts it out. The verdict cannot
 * contradict the read because it is the read's first line.
 *
 * These tests pin both halves — that the lift works on the shape the prompt asks for, and that
 * it REFUSES on everything else. A wrong lift is the expensive failure: it would either print
 * the same sentence twice or promote a table row to the verdict.
 */
describe("splitRead — the verdict is a slice of the read, not a second opinion", () => {
  it("lifts the opening paragraph and leaves the rest as the body", () => {
    const { headline, body } = splitRead(
      "Solid economics, fragile structure: $7.57 a lead is strong for a $1,900 product, but 93% of it rides one ad.\n\n## Where the money went\n\nThe automation angle carried it.",
    );
    expect(headline).toBe(
      "Solid economics, fragile structure: $7.57 a lead is strong for a $1,900 product, but 93% of it rides one ad.",
    );
    expect(body).toBe("## Where the money went\n\nThe automation angle carried it.");
    // The lifted sentence must not ALSO remain in the body — that is the duplication this
    // whole design exists to avoid.
    expect(body).not.toContain("Solid economics");
  });

  it("keeps a verdict that opens with bold or a digit", () => {
    // The structure test rejects markdown BULLETS (`- `/`* `) and NUMBERED items (`1. `), not
    // any line that happens to start with those characters. Rejecting these would silently
    // drop the verdict on a large share of real reads.
    expect(splitRead("**Not working yet.** You are $40 over break-even.\n\nRest.").headline).toBe(
      "**Not working yet.** You are $40 over break-even.",
    );
    expect(splitRead("3 of your 4 ads are too thin to judge.\n\nRest.").headline).toBe(
      "3 of your 4 ads are too thin to judge.",
    );
  });

  it("keeps a two-line verdict (a soft wrap is still one paragraph)", () => {
    const { headline, body } = splitRead("Not working yet.\nYou are $40 over break-even.\n\nRest.");
    expect(headline).toBe("Not working yet.\nYou are $40 over break-even.");
    expect(body).toBe("Rest.");
  });

  it("refuses to lift anything that is not plain prose", () => {
    // Each of these would put structure in the verdict slot instead of a sentence.
    const structural = [
      "## The verdict\n\nIt is not working.",
      "- It is not working\n- It costs too much\n\nRest.",
      "1. It is not working\n\nRest.",
      "| Ad | CPL |\n| --- | --- |\n\nRest.",
      "> A quote\n\nRest.",
      "```chart\n{}\n```\n\nRest.",
    ];
    for (const text of structural) {
      const out = splitRead(text);
      expect(out.headline, `should not lift from: ${text.slice(0, 20)}`).toBe("");
      expect(out.body).toBe(text.trim()); // and the read survives whole
    }
  });

  it("refuses a lead that is a paragraph of read rather than a verdict", () => {
    const long = `${"word ".repeat(120).trim()}.\n\nRest.`;
    expect(splitRead(long).headline).toBe("");
    expect(splitRead(long).body).toBe(long);
  });

  it("never lifts when there is no rest to leave behind", () => {
    // A single-paragraph read is all verdict; lifting it would empty the body.
    expect(splitRead("It is not working.")).toEqual({ headline: "", body: "It is not working." });
    expect(splitRead("It is not working.\n\n  \n")).toEqual({ headline: "", body: "It is not working." });
  });

  it("survives junk without throwing", () => {
    expect(splitRead(null)).toEqual({ headline: "", body: "" });
    expect(splitRead(undefined)).toEqual({ headline: "", body: "" });
    expect(splitRead("")).toEqual({ headline: "", body: "" });
    expect(splitRead(42)).toEqual({ headline: "", body: "" });
  });

  it("is idempotent on an already-split read", () => {
    // streamReason's fallback re-emits a coerced analysis through the partial callback, so a
    // second split must not promote paragraph two. The body it hands back has one paragraph
    // lifted already; splitting again must not silently eat another one.
    const once = splitRead("The verdict.\n\nParagraph two.\n\nParagraph three.");
    const twice = splitRead(once.body);
    expect(once.headline).toBe("The verdict.");
    // splitRead alone WOULD lift again — which is exactly why the caller guards on the
    // presence of a headline. Pin the real behaviour so the guard is never removed as
    // redundant.
    expect(twice.headline).toBe("Paragraph two.");
  });
});

describe("AnalysisSchema — the model writes ONE verdict, and writes it after reasoning", () => {
  it("has no headline field for the model to write separately", () => {
    expect(Object.keys(AnalysisSchema.shape)).not.toContain("headline");
  });

  it("declares body before composite_health, so the grade follows the reasoning", () => {
    // Key ORDER is load-bearing under grammar-compiled decoding: the model emits fields in
    // this order, so anything declared above `body` is committed to before the analysis exists.
    const keys = Object.keys(AnalysisSchema.shape);
    expect(keys.indexOf("body")).toBe(0);
    expect(keys.indexOf("composite_health")).toBeGreaterThan(keys.indexOf("body"));
  });

  it("lets a read amend the reason on a card it keeps", () => {
    // A card outlives the read that created it. Without this, a retraction in the body cannot
    // reach a card still arguing the retracted claim at priority 1.
    const worklist = AnalysisSchema.shape.worklist.element.shape;
    expect(Object.keys(worklist)).toContain("revised_why");
  });
});
