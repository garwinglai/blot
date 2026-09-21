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

  it("lifts the verdicts that real reads actually write", () => {
    /**
     * ⚠️ THESE THREE ARE VERBATIM FROM PRODUCTION, AND ALL THREE USED TO BE THROWN AWAY.
     * Re-running splitRead over every analysis Blot had ever written (2026-09-21) showed the
     * 420-char cap firing on 3 of the 7 reads that produced a real body — at 458, 460 and 540
     * characters. Every one was a well-formed verdict, and losing it blanked the campaigns
     * overview, chat context, the next run's continuity and the scheduler's notification.
     * Keep them here as fixtures: they are the length the model writes, so a future cap that
     * drops them fails this test instead of shipping.
     */
    const real = [
      "ROAS climbed to 2.51x over the last 7 days (up 72% from 1.46x the week before) at $38.41 a purchase, so the trend is genuinely good — but two things cap it: your ad account hit its spending limit and is throttled account-wide, and the main Ellie Pad page opens on the $99 three-pack when your ads imply a $37 single, which is exactly where checkouts leak. And with no product cost linked I can report ROAS but cannot tell you if any of this is actually profit.",
      "Nothing in the numbers has changed my read, so I won't pretend it has: over 7 days and $345, the ads did their job — a 2.8% link CTR, roughly 3x the 0.9% benchmark — but the campaign only ever produced **1 lead**, so cost per lead was never a readable number. At 0.14 leads a day it was about 63 days from the ~10 leads Meta needs to trust a cost figure. You paused it correctly. The thing to fix before relaunch isn't the creative; it's volume and the page.",
      "The campaign ended after $345 and one lead, and the honest read hasn't changed: delivery was genuinely good but the run never bought enough volume to price a lead. A 2.84% click rate is about 3x benchmark, yet a $156 CPM from a narrow US audience meant $345 only bought 63 link clicks — nowhere near the volume you'd need to trust a cost-per-lead number. The new page read is on file now, and it clears the page of the crime I once accused it of: the offer works, it just needs a faster phone load and some social proof before you relaunch.",
    ];
    for (const verdict of real) {
      expect(verdict.length).toBeGreaterThan(420); // the cap that used to drop it
      const { headline, body } = splitRead(`${verdict}\n\n## Next\n\nThe rest of the read.`);
      expect(headline, `should lift a ${verdict.length}-char verdict`).toBe(verdict);
      expect(body).toBe("## Next\n\nThe rest of the read.");
    }
  });

  it("degrades a paragraph-of-read to its opening sentence instead of dropping it", () => {
    // Past the cap the paragraph is no longer a verdict, but it is still the verdict's HOME —
    // throwing it away is what cost 43% of reads their headline. So lift the sentence it opens
    // with and leave the remainder at the top of the body: nothing duplicated, nothing lost.
    const long = `You are losing money. ${"Every word after this is read, not verdict. ".repeat(20)}\n\nRest.`;
    const { headline, body } = splitRead(long);
    expect(headline).toBe("You are losing money.");
    expect(body.startsWith("Every word after this is read, not verdict.")).toBe(true);
    expect(body.endsWith("Rest.")).toBe(true);
    expect(headline).not.toContain("Every word"); // the split landed on the sentence boundary
  });

  it("does not cut a verdict in the middle of its own number", () => {
    // A bare [.!?] split would end the headline at "$24." — worse than a long verdict.
    const long = `Profitable at $24.58 against a $31.90 break-even, 2.39x ROAS. ${"More read here. ".repeat(40)}\n\nRest.`;
    expect(splitRead(long).headline).toBe(
      "Profitable at $24.58 against a $31.90 break-even, 2.39x ROAS.",
    );
  });

  it("still refuses when an over-long lead has no sentence boundary to cut on", () => {
    // No stop anywhere means there is no honest split, so the body survives whole rather than
    // the headline taking an arbitrary slice of it.
    const runOn = `${"word ".repeat(200).trim()}\n\nRest.`;
    expect(splitRead(runOn).headline).toBe("");
    expect(splitRead(runOn).body).toBe(runOn);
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
