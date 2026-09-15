import { describe, it, expect } from "vitest";
import {
  keyMetric,
  bold,
  receipt,
  metricLead,
  optionList,
  nextStep,
  compose,
  sentences,
  stripBannedFromText,
  _internals,
} from "../voicePrimitives";

const { stripBanned, dollars } = _internals;

// ── stripBanned ───────────────────────────────────────────────────────────

describe("stripBanned", () => {
  it("replaces em dashes with sentence breaks", () => {
    expect(stripBanned("Heads up — projected cost")).toBe("Heads up . projected cost");
  });

  it("replaces semicolons with sentence breaks", () => {
    expect(stripBanned("bundle this; offer that")).toBe("bundle this. offer that");
  });

  it("replaces en dashes with hyphens", () => {
    expect(stripBanned("range $10–$20")).toBe("range $10-$20");
  });

  it("drops tildes", () => {
    expect(stripBanned("~50 sales")).toBe("50 sales");
  });

  it("replaces ellipsis with three dots", () => {
    expect(stripBanned("waiting…")).toBe("waiting...");
  });

  it("replaces curly quotes with straight quotes", () => {
    expect(stripBanned("“hello” and ‘world’")).toBe('"hello" and \'world\'');
  });

  it("leaves clean strings untouched", () => {
    expect(stripBanned("Plain prose with $300 and 32%.")).toBe("Plain prose with $300 and 32%.");
  });

  it("handles null/undefined", () => {
    expect(stripBanned(null)).toBe(null);
    expect(stripBanned(undefined)).toBe(undefined);
  });
});

// ── stripBannedFromText (prose-safe wrapper) ────────────────────────────────

describe("stripBannedFromText", () => {
  it("turns a spaced em dash into a sentence break and capitalizes the next word", () => {
    expect(stripBannedFromText("does both — no more choosing")).toBe(
      "does both. No more choosing",
    );
  });

  it("turns a semicolon into a sentence break and capitalizes", () => {
    expect(stripBannedFromText("leak-proof core; machine-washable")).toBe(
      "leak-proof core. Machine-washable",
    );
  });

  it("does NOT add a double period when a sentence already ended", () => {
    expect(stripBannedFromText("Done. — Next move.")).toBe("Done. Next move.");
  });

  /** Live 2026-09-14 campaign runs: every one of these came out as a stranded fragment. */
  it("keeps a question, an aside and a parenthetical whole", () => {
    expect(stripBannedFromText("What do you want more of — signups, trial starts, or something else?"))
      .toBe("What do you want more of: signups, trial starts, or something else?");
    expect(stripBannedFromText("Anything you'd change — angles, audience, the budget call — before I draft the images?"))
      .toBe("Anything you'd change (angles, audience, the budget call) before I draft the images?");
    expect(stripBannedFromText("Even a rough number — \"about 1 in 5\" — is enough."))
      .toBe("Even a rough number (\"about 1 in 5\") is enough.");
    expect(stripBannedFromText("what do you want to spend per day (or week, or month — your pick), and the goal?"))
      .toBe("what do you want to spend per day (or week, or month, your pick), and the goal?");
    expect(stripBannedFromText("It loads slowly — fix that. Which ad wins?")).toBe("It loads slowly. Fix that. Which ad wins?");
    expect(stripBannedFromText("**Ad 2** — Dark field on the left with the headline, the audience panel on the right: \"Broad — all ages\" flagged as draining budget."))
      .toBe("**Ad 2**. Dark field on the left with the headline, the audience panel on the right: \"Broad. All ages\" flagged as draining budget.");
    expect(stripBannedFromText("Say done — or [Continue without these](/action/say?text=Continue%20without%20these)"))
      .toBe("Say done. Or [Continue without these](/action/say?text=Continue%20without%20these)");
  });

  it("leaves the ellipsis intact", () => {
    expect(stripBannedFromText("wait... almost there")).toBe("wait... almost there");
  });

  it("converts en dashes to hyphens and keeps compound-word hyphens", () => {
    expect(stripBannedFromText("range $10–$20, ultra-absorbent")).toBe(
      "range $10-$20, ultra-absorbent",
    );
  });

  it("protects semicolons inside inline code", () => {
    expect(stripBannedFromText("run `a; b` then go")).toBe("run `a; b` then go");
  });

  it("protects punctuation inside URLs (citation links stay valid)", () => {
    expect(stripBannedFromText("see [docs](https://x.com/a;b~c)")).toBe(
      "see [docs](https://x.com/a;b~c)",
    );
  });

  it("preserves paragraph breaks (newlines)", () => {
    expect(stripBannedFromText("a — b\n\nc; d")).toBe("a. B\n\nc. D");
  });

  it("passes clean prose through unchanged", () => {
    const clean = "You hide the pee pad before guests arrive. Free returns.";
    expect(stripBannedFromText(clean)).toBe(clean);
  });

  it("handles null/undefined/empty", () => {
    expect(stripBannedFromText(null)).toBe(null);
    expect(stripBannedFromText(undefined)).toBe(undefined);
    expect(stripBannedFromText("")).toBe("");
  });
});

// ── dollars ───────────────────────────────────────────────────────────────

describe("dollars", () => {
  it("converts cents to whole dollars", () => {
    expect(dollars(30000)).toBe("$300");
  });

  it("rounds half cents up", () => {
    expect(dollars(30050)).toBe("$301"); // $300.50 → $301
  });

  it("rounds down when sub-half", () => {
    expect(dollars(30049)).toBe("$300");
  });

  it("returns $? for null/missing", () => {
    expect(dollars(null)).toBe("$?");
    expect(dollars(undefined)).toBe("$?");
    expect(dollars(NaN)).toBe("$?");
    expect(dollars(Infinity)).toBe("$?");
  });

  it("handles zero", () => {
    expect(dollars(0)).toBe("$0");
  });

  it("adds locale thousands separators", () => {
    expect(dollars(120000)).toBe("$1,200");
    expect(dollars(12000000)).toBe("$120,000");
  });
});

// ── keyMetric ─────────────────────────────────────────────────────────────

describe("keyMetric", () => {
  it("bolds a bare dollar amount", () => {
    expect(keyMetric(30000)).toBe("**$300**");
  });

  it("appends unit inside the bold", () => {
    expect(keyMetric(30000, "/day")).toBe("**$300/day**");
  });

  it("strips banned chars from the unit", () => {
    expect(keyMetric(30000, "/day—each")).toBe("**$300/day. each**");
  });

  it("renders $? for missing value", () => {
    expect(keyMetric(null)).toBe("**$?**");
  });
});

// ── bold ──────────────────────────────────────────────────────────────────

describe("bold", () => {
  it("wraps text in double asterisks", () => {
    expect(bold("inadequate")).toBe("**inadequate**");
  });

  it("strips banned chars from the term", () => {
    expect(bold("kill—rate")).toBe("**kill. rate**");
  });

  it("returns empty for empty/null input (so it splices safely)", () => {
    expect(bold("")).toBe("");
    expect(bold(null)).toBe("");
    expect(bold(undefined)).toBe("");
  });
});

// ── receipt ───────────────────────────────────────────────────────────────

describe("receipt", () => {
  it("appends a period when missing", () => {
    expect(receipt("Product locked in")).toBe("Product locked in.");
  });

  it("does not double-period", () => {
    expect(receipt("Pricing set.")).toBe("Pricing set.");
  });

  it("normalizes whitespace and replaces sentence-ender", () => {
    expect(receipt("  Budget set!  ")).toBe("Budget set.");
  });

  it("falls back to Got it on empty input", () => {
    expect(receipt("")).toBe("Got it.");
    expect(receipt(null)).toBe("Got it.");
    expect(receipt(undefined)).toBe("Got it.");
  });

  it("strips banned chars", () => {
    expect(receipt("Geo locked in—US only")).toBe("Geo locked in. US only.");
  });
});

// ── metricLead ────────────────────────────────────────────────────────────

describe("metricLead", () => {
  it("renders the profitability heads-up shape", () => {
    const out = metricLead({
      primary: { label: "cost to acquire a customer", cents: 4200 },
      compare: { label: "break-even cost per customer", cents: 3800 },
      loss: { cents: 400, perUnit: "in margin per sale" },
      context: { aov_cents: 12000, margin_pct: 32 },
    });
    expect(out).toBe(
      "**Heads up.** Projected **$42** cost to acquire a customer vs your **$38** break-even cost per customer." +
      " You'd lose roughly **$4** in margin per sale at these rates ($120 average order value at 32% product margin).",
    );
  });

  it("works without loss + context", () => {
    const out = metricLead({
      primary: { label: "cost to acquire a customer", cents: 4200 },
      compare: { label: "break-even cost per customer", cents: 3800 },
    });
    expect(out).toBe("**Heads up.** Projected **$42** cost to acquire a customer vs your **$38** break-even cost per customer.");
  });

  it("supports custom verdict phrase", () => {
    const out = metricLead({
      verdictPhrase: "One thing to flag",
      primary: { label: "daily spend", cents: 30000 },
      compare: { label: "recommended daily", cents: 20000 },
    });
    expect(out.startsWith("**One thing to flag.** Projected")).toBe(true);
  });

  it("strips banned chars from labels", () => {
    const out = metricLead({
      primary: { label: "cost—to—acquire", cents: 4200 },
      compare: { label: "break-even", cents: 3800 },
    });
    expect(out).not.toContain("—");
    expect(out).toContain("cost. to. acquire");
  });

  it("throws when primary or compare missing", () => {
    expect(() => metricLead({ primary: null, compare: { cents: 1 } })).toThrow();
    expect(() => metricLead({ primary: { cents: 1 } })).toThrow();
  });
});

// ── optionList ────────────────────────────────────────────────────────────

describe("optionList", () => {
  it("returns empty string for no items", () => {
    expect(optionList([])).toBe("");
    expect(optionList(null)).toBe("");
  });

  it("inlines a single option", () => {
    expect(optionList(["raise the average order value to $400"]))
      .toBe("One option: raise the average order value to $400.");
  });

  it("inlines two options as prose", () => {
    expect(optionList(["raise AOV to $400", "raise margin to 40%"]))
      .toBe("Two options: raise AOV to $400 or raise margin to 40%.");
  });

  it("renders 3+ items as markdown bullets", () => {
    const out = optionList([
      "raise the average order value to $400",
      "raise the product margin to 40%",
      "pick a different product with stronger economics",
    ]);
    expect(out).toBe(
      "- raise the average order value to $400\n" +
      "- raise the product margin to 40%\n" +
      "- pick a different product with stronger economics",
    );
  });

  it("prepends lead line when provided with bullets", () => {
    const out = optionList(
      ["item one full clause", "item two full clause", "item three full clause"],
      { lead: "Three things worth knowing before you commit:" },
    );
    expect(out).toBe(
      "Three things worth knowing before you commit:\n\n" +
      "- item one full clause\n" +
      "- item two full clause\n" +
      "- item three full clause",
    );
  });

  it("does not prepend lead for inline cases", () => {
    const out = optionList(["only thing"], { lead: "Heads up:" });
    expect(out).toBe("One option: only thing.");
  });

  it("strips banned chars from items + lead", () => {
    const out = optionList(
      ["bundle this; offer that", "raise margin—10%", "swap product"],
      { lead: "Three knobs—pick one:" },
    );
    expect(out).not.toContain("—");
    expect(out).not.toContain(";");
  });

  it("filters out empty items after stripping", () => {
    const out = optionList(["valid item one", "", null, "valid item two"]);
    expect(out).toBe("Two options: valid item one or valid item two.");
  });
});

// ── nextStep ──────────────────────────────────────────────────────────────

describe("nextStep", () => {
  it("trims whitespace, preserves terminal punctuation", () => {
    expect(nextStep("  Want to push through anyway?  ")).toBe("Want to push through anyway?");
  });

  it("strips banned chars", () => {
    expect(nextStep("Push through—or fix one first?")).toBe("Push through. or fix one first?");
  });

  it("returns empty for empty input", () => {
    expect(nextStep("")).toBe("");
    expect(nextStep(null)).toBe("");
  });
});

// ── compose ───────────────────────────────────────────────────────────────

describe("compose", () => {
  it("joins parts with double newline", () => {
    expect(compose(["one", "two", "three"])).toBe("one\n\ntwo\n\nthree");
  });

  it("drops empty + nullish parts", () => {
    expect(compose(["one", "", null, undefined, "two"])).toBe("one\n\ntwo");
  });

  it("trims each part", () => {
    expect(compose(["  one  ", "  two  "])).toBe("one\n\ntwo");
  });

  it("returns empty string when no usable parts", () => {
    expect(compose([])).toBe("");
    expect(compose([null, "", undefined])).toBe("");
    expect(compose(null)).toBe("");
  });
});

// ── sentences ─────────────────────────────────────────────────────────────

describe("sentences", () => {
  it("joins parts with single space", () => {
    expect(sentences(["First.", "Second.", "Third."])).toBe("First. Second. Third.");
  });

  it("drops empty + nullish parts", () => {
    expect(sentences(["One.", "", null, undefined, "Two."])).toBe("One. Two.");
  });

  it("trims each part", () => {
    expect(sentences(["  Hi.  ", "  Bye.  "])).toBe("Hi. Bye.");
  });

  it("returns empty when no usable parts", () => {
    expect(sentences([])).toBe("");
    expect(sentences(null)).toBe("");
  });
});

// ── integration: the profitability preamble shape ────────────────────────

describe("composed profitability preamble", () => {
  it("assembles receipt + metricLead + optionList + nextStep without banned chars", () => {
    const out = compose([
      receipt("Pricing set"),
      metricLead({
        primary: { label: "cost to acquire a customer", cents: 4200 },
        compare: { label: "break-even cost per customer", cents: 3800 },
        loss: { cents: 400, perUnit: "in margin per sale" },
        context: { aov_cents: 12000, margin_pct: 32 },
      }),
      optionList(
        [
          "raise the average order value to $130+ by bundling with a complementary accessory",
          "raise the product margin to about 35% by renegotiating supplier costs",
          "pick a different product with stronger economics from your catalog",
        ],
        { lead: "Three things worth knowing before you commit:" },
      ),
      nextStep("Want to push through anyway, or fix one of these first?"),
    ]);

    // No banned chars anywhere
    expect(out).not.toMatch(/[—–;~…“”‘’]/);
    // Opens with a conversational receipt sentence, not a heading
    expect(out.startsWith("Pricing set.")).toBe(true);
    // Bullets present
    expect(out).toContain("\n- raise the average order value");
    // Closing question intact
    expect(out.endsWith("Want to push through anyway, or fix one of these first?")).toBe(true);
  });

  it("degrades cleanly to short prose when only 2 options exist", () => {
    const out = compose([
      receipt("Pricing set"),
      optionList(["raise AOV to $130+", "swap to a higher-margin SKU"]),
    ]);
    expect(out).toBe("Pricing set.\n\nTwo options: raise AOV to $130+ or swap to a higher-margin SKU.");
  });
});
