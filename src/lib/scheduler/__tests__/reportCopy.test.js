/**
 * Written against the exact string a live run produced, which is how the bug was
 * found: the analyzer's `headline` is its opening PARAGRAPH, and forwarding it whole
 * made a 350-character email subject with literal asterisks in it.
 */
import { describe, it, expect } from "vitest";
import { splitHeadline, stripMarkdown } from "../reportCopy";

// Verbatim from the synthetic run on 2026-09-21.
const REAL = "Profitable and holding above break-even, but slipping and leaning hard on one ad. "
  + "Your cost per purchase is **$24.58** against a $31.90 break-even, ROAS 2.39x — money is "
  + "being made. The problem is where it comes from: the UGC video carries the campaign at "
  + "$20.32 a sale while the Studio Hero image is running at $33.78, just over the line into a loss.";

describe("splitHeadline — the live case", () => {
  const { headline, rest } = splitHeadline(REAL);

  it("keeps the verdict sentence as the headline", () => {
    expect(headline).toBe("Profitable and holding above break-even, but slipping and leaning hard on one ad.");
  });

  it("fits a subject line", () => {
    expect(headline.length).toBeLessThanOrEqual(100);
  });

  it("keeps everything else, rather than throwing it away", () => {
    expect(rest).toContain("$24.58");
    expect(rest).toContain("just over the line into a loss.");
  });

  it("leaves no markdown for a surface that cannot render it", () => {
    expect(headline).not.toContain("**");
    expect(rest).not.toContain("**");
    expect(rest).toContain("$24.58"); // the number survives, only the asterisks go
  });
});

describe("splitHeadline — the shapes a read can arrive in", () => {
  it("handles a single sentence with nothing after it", () => {
    expect(splitHeadline("Spending with no conversions yet.")).toEqual({
      headline: "Spending with no conversions yet.", rest: "",
    });
  });

  it("does not split inside a number or a decimal", () => {
    // "$24.58" and "2.39x" both contain a dot; only a dot followed by a space ends
    // a sentence, or the headline would read "Your cost per purchase is $24."
    const { headline } = splitHeadline("Your cost per purchase is $24.58 and ROAS is 2.39x. Next line.");
    expect(headline).toBe("Your cost per purchase is $24.58 and ROAS is 2.39x.");
  });

  it("cuts an overlong first sentence at a word and keeps the tail in the body", () => {
    const long = `${"word ".repeat(40)}end. And then more.`;
    const { headline, rest } = splitHeadline(long);
    expect(headline.length).toBeLessThanOrEqual(101); // the cap plus the ellipsis
    expect(headline.endsWith("…")).toBe(true);
    expect(headline).not.toMatch(/\s…$/); // cut at a word, not leaving a dangling space
    expect(rest).toContain("And then more.");
  });

  it("survives an empty or missing read", () => {
    expect(splitHeadline("")).toEqual({ headline: "", rest: "" });
    expect(splitHeadline(null)).toEqual({ headline: "", rest: "" });
    expect(splitHeadline(undefined)).toEqual({ headline: "", rest: "" });
  });

  it("flattens a read that arrives with line breaks", () => {
    const { headline } = splitHeadline("Costs are climbing.\n\nThe top ad still holds.");
    expect(headline).toBe("Costs are climbing.");
  });
});

describe("stripMarkdown", () => {
  it("unwraps bold, emphasis, code and links", () => {
    expect(stripMarkdown("**bold** and _em_ and `code`")).toBe("bold and em and code");
    expect(stripMarkdown("see [the report](https://x.test/y)")).toBe("see the report");
  });

  it("leaves a mid-word underscore alone", () => {
    // Entity names and event names carry them: purchase_value, adset_id.
    expect(stripMarkdown("optimize on purchase_value events")).toBe("optimize on purchase_value events");
  });

  it("leaves plain prose untouched", () => {
    expect(stripMarkdown("Cost per sale is $24.58, ROAS 2.39x.")).toBe("Cost per sale is $24.58, ROAS 2.39x.");
  });
});

/**
 * A second live run wrote a long opening sentence whose thought ended at a colon,
 * and the plain character cap sliced it mid-phrase: "...at $24.58 against a…".
 * The writer's own punctuation is a better cut than a counted character.
 */
describe("splitHeadline — cutting a long first sentence", () => {
  const REAL_2 = "Profitable but drifting down, and one ad is the anchor: you're buying purchases "
    + "at $24.58 against a $32.33 break-even (2.39x ROAS on a 1.82x break-even), so this "
    + "campaign makes money on your margin.";

  it("cuts at the writer's clause break, not mid-phrase", () => {
    const { headline, rest } = splitHeadline(REAL_2);
    expect(headline).toBe("Profitable but drifting down, and one ad is the anchor");
    expect(headline).not.toContain("…"); // a complete thought needs no ellipsis
    expect(rest).toContain("$24.58");
  });

  it("lifts the tail's first letter so the body is not a fragment", () => {
    const { rest } = splitHeadline(REAL_2);
    expect(rest.startsWith("You're buying")).toBe(true);
  });

  it("ignores a clause break too early to be a verdict on its own", () => {
    // "Profitable:" is not a headline — fall through to the word cut.
    const { headline } = splitHeadline(`Profitable: ${"and more detail ".repeat(12)}done.`);
    expect(headline).not.toBe("Profitable");
    expect(headline.endsWith("…")).toBe(true);
  });

  it("still prefers a real sentence end over any clause break", () => {
    const { headline } = splitHeadline("Costs are climbing: fast. The top ad still holds.");
    expect(headline).toBe("Costs are climbing: fast.");
  });

  it("leaves a hyphenated word alone", () => {
    // `break-even` must not be read as a dash clause break.
    const { headline } = splitHeadline(`You are above break-even ${"x".repeat(120)}`);
    expect(headline).not.toBe("You are above break");
  });
});
