/**
 * The chat line for the landing-page check.
 *
 * The bug this closes: a page that checked out CLEAN wrote zero decision_notes, so the model saw
 * nothing worth mentioning and never told the owner their page had been opened at all. The
 * outcome that needs saying out loud is precisely the one that leaves no other trace.
 */
import { describe, it, expect } from "vitest";
import { buildDestinationCheckNote } from "../checkPlanDestination";

const withCheck = (check) => ({ destination_check: check });
const URL = "https://shop.com/serum";

describe("nothing to say", () => {
  it("returns null when no check was stamped (a lead-form campaign)", () => {
    expect(buildDestinationCheckNote({})).toBeNull();
    expect(buildDestinationCheckNote(null)).toBeNull();
    expect(buildDestinationCheckNote(withCheck(null))).toBeNull();
  });

  it("returns null when the record has no URL", () => {
    expect(buildDestinationCheckNote(withCheck({ status: "clean" }))).toBeNull();
  });

  it("stays silent when Blot's OWN read failed — our miss, nothing for the owner to act on", () => {
    expect(buildDestinationCheckNote(withCheck({ url: URL, status: "unjudged" }))).toBeNull();
  });
});

describe("a clean page — the outcome with no other trace", () => {
  const note = buildDestinationCheckNote(withCheck({ url: URL, status: "clean", findings: [] }));

  it("tells the model which page was read and what came of it", () => {
    expect(note).toMatch(/^FACT:/);
    expect(note).toContain(URL);
    expect(note).toMatch(/found nothing wrong with it/i);
  });

  // With the findings card gone, this reply is the only thing standing between "your page checks
  // out" and "nobody ever opened your page" — which look identical from the outside. Blot cannot
  // know that from anywhere else, so it's stated as a fact about the product, not as an order.
  it("tells it that nothing else in the chat says any of this", () => {
    expect(note).toMatch(/your reply is the only place they hear it/i);
    expect(note).toMatch(/Review step before launch lists all of it/i);
  });
});

describe("a page with problems", () => {
  const note = buildDestinationCheckNote(
    withCheck({
      url: URL,
      status: "issues",
      findings: [
        { severity: "critical", issue: "Page sells a different product", fix: "Point the ads at the serum page" },
        { severity: "warn", issue: "No price shown", fix: "Show the $48 price" },
      ],
    }),
  );

  // Everything, not a curated subset. An earlier version withheld the warns and told Blot to
  // mention that it had some — which decided, in advance and without seeing the conversation,
  // something Blot is better placed to judge while holding it.
  it("hands over every finding with its fix", () => {
    expect(note).toContain("Page sells a different product");
    expect(note).toContain("Point the ads at the serum page");
    expect(note).toContain("No price shown");
    expect(note).toContain("Show the $48 price");
  });

  // Severity as a plain consequence, not a label Blot has to decode into a house taxonomy.
  it("says what each severity MEANS rather than naming a tier", () => {
    expect(note).toMatch(/would stop the campaign working at all/i);
    expect(note).toMatch(/would not stop it working/i);
    expect(note).not.toMatch(/\bcritical\b/);
  });

  it("states the facts Blot can't see: how many, nothing else, nothing blocks", () => {
    expect(note).toMatch(/None of it blocks the launch/i);
    expect(note).toMatch(/and nothing else/i);
    // The count, because "one thing worth fixing" then a list of three is what happens without
    // a number in hand. It's a fact about the findings, not an instruction about the sentence.
    expect(note).toMatch(/You found 2 things/);
  });

  it("counts a single finding in the singular", () => {
    const one = buildDestinationCheckNote(
      withCheck({ url: URL, status: "issues", findings: [{ severity: "warn", issue: "i", fix: "f" }] }),
    );
    expect(one).toMatch(/You found 1 thing,/);
  });
});

// The whole point of the rewrite. These notes carry what happened; how to say it is Blot's, and
// an instruction that specific is easier to follow than to absorb — the replies came out recited.
describe("it hands over facts, never a script", () => {
  const every = [
    { url: URL, status: "clean", findings: [] },
    { url: URL, status: "clean", findings: [], reused: true, checked_at: "2026-08-01T00:00:00Z" },
    { url: URL, status: "issues", findings: [{ severity: "critical", issue: "i", fix: "f" }] },
    { url: URL, status: "issues", findings: [{ severity: "warn", issue: "i", fix: "f" }] },
    { url: URL, status: "unreachable" },
    { url: URL, status: "empty" },
  ].map((c) => buildDestinationCheckNote(withCheck(c)));

  it.each([
    ["a length budget", /in one (short )?line|keep it to a line|one line at most/i],
    ["an ordering rule", /worst[- ]costing first|lead with/i],
    ["something to withhold", /don't list|don't bring|unless they ask|only bring it up/i],
    ["a sentence to write", /tell (them|the user) that|say so in/i],
  ])("never dictates %s", (_label, pattern) => {
    for (const n of every) expect(n).not.toMatch(pattern);
  });

  it("still states every one as a fact", () => {
    for (const n of every) expect(n).toMatch(/^FACT:/);
  });
});

describe("the page couldn't be read", () => {
  it("is honest that an unreachable page may just be blocking bots", () => {
    const note = buildDestinationCheckNote(withCheck({ url: URL, status: "unreachable" }));
    expect(note).toMatch(/blocks automated visits/i);
    expect(note).toMatch(/nothing has confirmed this page works/i);
  });

  it("covers an empty page and a non-web destination", () => {
    expect(buildDestinationCheckNote(withCheck({ url: URL, status: "empty" }))).toMatch(/no readable text/i);
    expect(buildDestinationCheckNote(withCheck({ url: "myapp://x", status: "not_a_web_page" }))).toMatch(/not a normal web address/i);
  });

  it("says plainly that nobody has looked, rather than telling Blot what to ask for", () => {
    const note = buildDestinationCheckNote(withCheck({ url: URL, status: "unreachable" }));
    expect(note).toMatch(/nobody has looked at it/i);
    expect(note).not.toMatch(/ask them to/i);
  });
});
