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

describe("a clean page — Blot knows, and decides for itself whether to say so", () => {
  const note = buildDestinationCheckNote(withCheck({ url: URL, status: "clean", findings: [] }));

  it("still tells the model the page was opened and what came of it", () => {
    expect(note).toBeTruthy();
    expect(note).toContain(URL);
  });

  // The plan card reports a clean page on its own now, so an instruction to also mention it
  // bought a second copy of the same receipt — and the instruction was doing the talking.
  it("does not order a sentence about it, or budget one", () => {
    expect(note).not.toMatch(/one line at most/i);
    expect(note).not.toMatch(/mention it in passing/i);
    expect(note).not.toMatch(/don't dwell/i);
  });

  it("leaves it to Blot to judge whether it's relevant to what was asked", () => {
    expect(note).toMatch(/only bring it up if it's relevant/i);
  });

  it("states the fact without dictating the sentence, so the reply stays in Blot's voice", () => {
    // An earlier version handed over a sample line and the model shipped it near-verbatim,
    // which is how a reply starts sounding recited.
    expect(note).toMatch(/^FACT:/);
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

  it("hands over every finding with its fix", () => {
    expect(note).toContain("Page sells a different product");
    expect(note).toContain("Point the ads at the serum page");
    expect(note).toContain("No price shown");
    expect(note).toContain("Show the $48 price");
  });

  it("says it doesn't block the launch", () => {
    expect(note).toMatch(/doesn't block the launch/i);
  });

  it("forbids adding findings beyond the list", () => {
    expect(note).toMatch(/don't add findings of your own/i);
  });
});

describe("the page couldn't be read", () => {
  it("is honest that an unreachable page may just be blocking bots", () => {
    const note = buildDestinationCheckNote(withCheck({ url: URL, status: "unreachable" }));
    expect(note).toMatch(/blocks automated visits/i);
    expect(note).toMatch(/confirm it works/i);
  });

  it("covers an empty page and a non-web destination", () => {
    expect(buildDestinationCheckNote(withCheck({ url: URL, status: "empty" }))).toMatch(/no readable text/i);
    expect(buildDestinationCheckNote(withCheck({ url: "myapp://x", status: "not_a_web_page" }))).toMatch(/not a normal web address/i);
  });

  it("asks the owner to check it themselves, since Blot couldn't", () => {
    const note = buildDestinationCheckNote(withCheck({ url: URL, status: "unreachable" }));
    expect(note).toMatch(/open it themselves/i);
  });
});
