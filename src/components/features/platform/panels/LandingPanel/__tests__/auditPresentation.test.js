import { describe, it, expect } from "vitest";
import {
  presentVerdict, countLine, locationLabel, isLocatable, effortLabel,
  shotViewport, shotLabel, speedDiagnosis, groupBySeverity, tagGapWorthShowing, speedCauses,
  lighthouseScore, paidLoadSeconds, speedVerdict, speedDelta, speedSource, speedIsSteady,
  speedIsFieldMeasured,
} from "../auditPresentation";

describe("a failed read never looks like a clean page", () => {
  // "Your page is fine" and "nobody could open your page" are different facts, and the second one
  // silently wearing the first one's clothes is the worst outcome this surface has.
  it("gives a dead link its own header, not an empty verdict", () => {
    const v = presentVerdict({ status: "dead", error: "That address returns 404." });
    expect(v.failed).toBe(true);
    expect(v.label).toMatch(/isn't there/i);
    expect(v.detail).toContain("404");
  });

  it("gives an unreachable page its own header too", () => {
    expect(presentVerdict({ status: "unreachable" }).failed).toBe(true);
  });

  it("reads a clean page as ready", () => {
    const v = presentVerdict({ status: "ok", verdict: "ready" });
    expect(v.failed).toBe(false);
    expect(v.tone).toBe("good");
  });

  it("falls back to a real verdict rather than rendering nothing", () => {
    expect(presentVerdict({ status: "ok", verdict: "nonsense" }).label).toBeTruthy();
  });
});

describe("the counts line, which is what replaces a made-up score", () => {
  it("counts by severity in worst-first order", () => {
    expect(countLine([
      { severity: "minor" }, { severity: "critical" }, { severity: "important" }, { severity: "critical" },
    ])).toBe("2 critical, 1 worth fixing, 1 minor");
  });

  it("says so plainly when there is nothing to fix", () => {
    expect(countLine([])).toBe("Nothing to fix");
  });
});

describe("where a finding lives, in words the owner can act on", () => {
  // The section number is an artifact of how the page was photographed. The owner has never seen
  // one and cannot find "section 4", so it must never reach them.
  it("never prints the section number", () => {
    expect(locationLabel({ viewport: "mobile", section: 4 })).not.toMatch(/4/);
  });

  it("calls section 1 what it actually is", () => {
    expect(locationLabel({ viewport: "mobile", section: 1 })).toBe("Before scrolling on mobile");
  });

  it("says whole page when there is no location", () => {
    expect(locationLabel({ viewport: "mobile", section: 0 })).toBe("Applies to the whole page");
    expect(locationLabel({ section: 2 })).toBe("Applies to the whole page");
  });

  /**
   * Desktop findings used to be unclickable, because the viewer could only draw the mobile capture
   * and a desktop section number would have scrolled it to a place computed from a different set of
   * screens. Both viewports are stored and served now, so the exclusion is gone with its reason.
   */
  it("is clickable whenever a finding names a device and a place on it", () => {
    expect(isLocatable({ viewport: "desktop", section: 2 })).toBe(true);
    expect(isLocatable({ viewport: "mobile", section: 2 })).toBe(true);
    expect(isLocatable({ viewport: "both", section: 2 })).toBe(true);
    expect(isLocatable({ viewport: "mobile", section: 0 })).toBe(false);
    expect(isLocatable({ section: 2 })).toBe(false);
  });
});

/**
 * ⚠️ SECTION NUMBERS RESTART PER DEVICE, so a section is only a place once you know which render it
 * was counted on. Pick the wrong one and the crop shows a different part of the page with total
 * confidence, which is worse than showing no picture at all.
 */
describe("which device's picture a finding gets", () => {
  it("resolves 'both' to the phone, where the ad clicks land", () => {
    expect(shotViewport({ viewport: "both", section: 3 })).toBe("mobile");
  });

  it("keeps a device-specific finding on its own device", () => {
    expect(shotViewport({ viewport: "desktop", section: 3 })).toBe("desktop");
    expect(shotViewport({ viewport: "mobile", section: 3 })).toBe("mobile");
  });

  it("has no picture for a finding about the whole page", () => {
    expect(shotViewport({ viewport: "mobile", section: 0 })).toBe(null);
    expect(shotViewport({ section: 3 })).toBe(null);
  });

  // Same rule as locationLabel: the owner has never seen a "section 3" and cannot find one.
  it("captions the crop without ever printing the section number", () => {
    expect(shotLabel({ viewport: "mobile", section: 1 })).toBe("The first screen, on a phone");
    expect(shotLabel({ viewport: "desktop", section: 3 })).toBe("Further down the page, on desktop");
    expect(shotLabel({ viewport: "mobile", section: 3 })).not.toMatch(/3/);
  });
});

/**
 * ⚠️ THE DESKTOP READING EXISTS TO NAME THE CULPRIT, NOT TO ADD A NUMBER. "Your page takes 4.4
 * seconds" is true and useless — the fix is either a developer (too much on the page for a phone)
 * or a host (slow for everyone), and one measurement cannot tell them apart.
 */
describe("what kind of slow the page is", () => {
  const pair = (phone, desktop) => ({
    paid: { lab: { largest_contentful_paint_ms: phone * 1000 } },
    desktop: desktop == null ? null : { lab: { largest_contentful_paint_ms: desktop * 1000 } },
  });

  it("sends a heavy page to whoever built it", () => {
    const d = speedDiagnosis(pair(4.4, 1.8));
    expect(d.headline).toMatch(/fine on a desktop/i);
    expect(d.detail).toMatch(/too heavy for a phone/i);
    expect(d.desktop).toBe(1.8);
  });

  it("sends a page that is slow everywhere to the host instead", () => {
    const d = speedDiagnosis(pair(4.4, 4.1));
    expect(d.headline).toMatch(/both/i);
    expect(d.detail).toMatch(/hosting/i);
  });

  /**
   * ⚠️ THE CASE A RATIO GETS WRONG. Desktop beats mobile on nearly every page, so "1.5x faster"
   * would call this a phone problem — when 3.2s on a desktop is itself slow and the truthful answer
   * is that the page is slow for everyone. Chrome's 2.5s line, not one we invented.
   */
  it("does not call a faster-but-still-slow desktop fine", () => {
    expect(speedDiagnosis(pair(4.4, 3.2)).detail).toMatch(/hosting/i);
  });

  it("says nothing about a page that is not slow", () => {
    expect(speedDiagnosis(pair(1.9, 0.9))).toBe(null);
  });

  /** A failed desktop pass costs the diagnosis, never the reading above it. */
  it("says nothing when there is no desktop reading", () => {
    expect(speedDiagnosis(pair(4.4, null))).toBe(null);
    expect(speedDiagnosis(null)).toBe(null);
  });
});

describe("speed, judged by Google's thresholds rather than ours", () => {
  const speed = (paidLcp, directLcp) => ({
    paid: { lab: { largest_contentful_paint_ms: paidLcp, performance_score: 42 } },
    direct: directLcp ? { lab: { largest_contentful_paint_ms: directLcp } } : null,
  });

  it("reads the PAID number, because that is who the page is bought for", () => {
    expect(paidLoadSeconds(speed(7320, 4381))).toBe(7.3);
  });

  it("prefers real-visitor data over the simulated run", () => {
    const withField = { paid: { field: { largest_contentful_paint_ms: 2100 }, lab: { largest_contentful_paint_ms: 7300 } } };
    expect(paidLoadSeconds(withField)).toBe(2.1);
  });

  it("uses Chrome's own good/poor boundaries", () => {
    expect(speedVerdict(2.4).tone).toBe("good");
    expect(speedVerdict(3.0).tone).toBe("warn");
    expect(speedVerdict(4.5).tone).toBe("bad");
  });

  it("surfaces Google's score, and nothing we invented", () => {
    expect(lighthouseScore(speed(3000))).toBe(42);
    expect(lighthouseScore(null)).toBeNull();
  });

  it("has nothing to say when there is no reading", () => {
    expect(paidLoadSeconds(null)).toBeNull();
    expect(speedVerdict(null)).toBeNull();
  });
});

/**
 * ⚠️ THE BUG THIS EXISTS FOR. The provenance lives on `speed.paid.source`, not `speed.source`. The
 * panel read the wrong path, so a line reading "one simulated mobile run (no real-visitor data for
 * this page or this site yet)" never rendered — and a Lighthouse PREDICTION was shown to the owner
 * as a measurement of their real visitors, with a decimal place on it.
 */
describe("the number is never presented as more than it is", () => {
  const sourced = (s) => ({ paid: { source: s, lab: { largest_contentful_paint_ms: 4390 } } });

  it("finds the source on the reading, not on the wrapper", () => {
    expect(speedSource(sourced("one simulated mobile run"))).toBe("one simulated mobile run");
  });

  it("falls back to the direct reading's source when the paid run has none", () => {
    expect(speedSource({ paid: null, direct: { source: "real visitors" } })).toBe("real visitors");
  });

  it("has no source to show when there is no reading", () => {
    expect(speedSource(null)).toBeNull();
    expect(speedSource({})).toBeNull();
  });

  // blot.dev measured 4390ms tagged and 5771ms untagged in the same pass. Quoting "4.4s" to a tenth
  // implies a precision that pair does not support.
  it("calls the reading unsteady when the two runs disagree by over a second", () => {
    expect(speedIsSteady({
      paid: { lab: { largest_contentful_paint_ms: 4390 } },
      direct: { lab: { largest_contentful_paint_ms: 5771 } },
    })).toBe(false);
  });

  it("calls it steady when they agree closely", () => {
    expect(speedIsSteady({
      paid: { lab: { largest_contentful_paint_ms: 4390 } },
      direct: { lab: { largest_contentful_paint_ms: 4500 } },
    })).toBe(true);
  });

  it("treats a single reading as steady rather than hedging for no reason", () => {
    expect(speedIsSteady({ paid: { lab: { largest_contentful_paint_ms: 4390 } }, direct: null })).toBe(true);
  });
});

describe("how much work a fix is, which is what turns a list into a plan", () => {
  it("names each level in the owner's terms", () => {
    expect(effortLabel("quick")).toBe("Quick fix");
    // ⚠️ IT USED TO SAY "NEEDS A DEVELOPER", which asserts something about the reader that is
    // usually wrong: most people running their own ads are on Shopify, Wix or a funnel builder, or
    // the site was built by someone they no longer talk to. How BIG the job is, is the useful half.
    expect(effortLabel("project")).toBe("Bigger job");
  });

  // Never promise a quick win we cannot back.
  it("degrades an unknown effort to the middle, not to 'quick'", () => {
    expect(effortLabel("trivial")).toBe("Some work");
    expect(effortLabel(undefined)).toBe("Some work");
  });
});

describe("the before/after, which is what makes fixing the page feel worth it", () => {
  const reading = (ms) => ({ paid: { lab: { largest_contentful_paint_ms: ms } } });

  it("reports a real improvement", () => {
    const d = speedDelta(reading(2100), { speed: reading(7200) });
    expect(d).toEqual({ before: 7.2, now: 2.1, improved: true });
  });

  it("reports a regression too", () => {
    expect(speedDelta(reading(7200), { speed: reading(2100) }).improved).toBe(false);
  });

  // Lighthouse jitters by a few percent between identical runs. Reporting that as a change would
  // tell someone their untouched page moved.
  it("stays quiet when the difference is within measurement noise", () => {
    expect(speedDelta(reading(2100), { speed: reading(2200) })).toBeNull();
  });

  it("stays quiet on a first read", () => {
    expect(speedDelta(reading(2100), null)).toBeNull();
  });
});

/**
 * ⚠️ SEVERITY IS A PROPERTY OF A RUN, NOT OF A ROW. Printed on every finding it said "Worth fixing"
 * four times in five — the least informative word in the line, in the position the eye lands on.
 * The list is already sorted worst-first, so all a per-row label ever conveyed was where one
 * severity ends and the next begins, which a heading says once and says better.
 */
describe("findings group under their severity", () => {
  const f = (severity, action) => ({ severity, action, section: 0 });

  it("collapses a run into one group", () => {
    const groups = groupBySeverity([f("important", "a"), f("important", "b"), f("minor", "c")]);
    expect(groups.map((g) => g.severity)).toEqual(["important", "minor"]);
    expect(groups[0].items).toHaveLength(2);
  });

  /** ⚠️ ONE RANKED TO-DO LIST. Restarting at 1 per group turns a priority order into three lists. */
  it("numbers straight through the groups rather than restarting", () => {
    const groups = groupBySeverity([f("critical", "a"), f("important", "b"), f("minor", "c")]);
    expect(groups.flatMap((g) => g.items.map((i) => i.index))).toEqual([1, 2, 3]);
  });

  it("labels each group in the owner's words", () => {
    expect(groupBySeverity([f("important", "a")])[0].label).toBe("Worth fixing");
  });

  /**
   * The sort upstream guarantees severities are contiguous, but a stray order must degrade into an
   * extra heading rather than silently filing a critical under "Minor".
   */
  it("starts a new group rather than merging an out-of-order severity", () => {
    const groups = groupBySeverity([f("minor", "a"), f("critical", "b"), f("minor", "c")]);
    expect(groups.map((g) => g.severity)).toEqual(["minor", "critical", "minor"]);
  });

  it("has nothing to group when there is nothing to change", () => {
    expect(groupBySeverity([])).toEqual([]);
    expect(groupBySeverity()).toEqual([]);
  });
});

/**
 * ⚠️ THE DESKTOP RUN IS THE CONTROL FOR THE CACHE STORY, because it carries the same tracking tags.
 * Live on blot.dev: 7.2s on a phone with tags, 4.1s typed directly, 1.3s on a desktop WITH THE SAME
 * TAGS. If tags were bypassing a cache the desktop run would be slow too — it was the fastest of the
 * three. Blot led with "fix the CDN cache", marked needs-a-developer, on evidence that refuted it.
 */
describe("when the tag gap is worth showing at all", () => {
  const trio = (phone, direct, desktop) => ({
    paid: { lab: { largest_contentful_paint_ms: phone * 1000 } },
    direct: { lab: { largest_contentful_paint_ms: direct * 1000 } },
    desktop: desktop == null ? null : { lab: { largest_contentful_paint_ms: desktop * 1000 } },
  });

  it("drops it when the desktop run carrying the same tags is fast", () => {
    expect(tagGapWorthShowing(trio(7.2, 4.1, 1.3))).toBe(false);
  });

  it("keeps it when desktop is slow too, which is what a cache miss looks like", () => {
    // The two mobile runs still have to agree, so this pair is deliberately close.
    expect(tagGapWorthShowing(trio(7.2, 6.5, 6.9))).toBe(true);
  });

  /** No desktop reading is not evidence AGAINST the theory, so the line still runs. */
  it("keeps it when there is no desktop reading to check against", () => {
    expect(tagGapWorthShowing(trio(7.2, 6.5, null))).toBe(true);
  });

  /**
   * ⚠️ A GAP BETWEEN TWO DISAGREEING RUNS IS NOT A GAP. This domain measured 4248, 4254, 4287 and
   * 4381ms, then 7185, 7232 and 7334ms, on one untouched URL. speedIsSteady already prints "about
   * 7s" for that reason; quoting a precise 3.1s difference underneath contradicted it.
   */
  it("drops it when the two mobile runs disagree by more than a second", () => {
    expect(tagGapWorthShowing(trio(7.2, 4.1, 6.9))).toBe(false);
  });
});

/**
 * ⚠️ THE HALF OF THE SPEED SECTION THAT IS NOT A GUESS. Everything else Blot says about a slow page
 * is bounded by what a screenshot and a timing can show; these come from Lighthouse, per file, in
 * the same run the number came from. The report used to end at "7 seconds" and leave the owner to
 * work out why themselves, while we stored the answer and never drew it.
 */
describe("what Google measured as the cause, ready to render", () => {
  const speed = (opportunities) => ({ paid: { lab: { opportunities } } });

  it("renders the file and what fixing it saves", () => {
    const [c] = speedCauses(speed([
      { id: "unused-javascript", title: "Reduce unused JavaScript", savings_ms: 1200, files: ["main.js"] },
    ]));
    expect(c.title).toBe("Reduce unused JavaScript");
    expect(c.saving).toBe("about 1.2s");
    expect(c.detail).toBe("main.js");
  });

  /** The element the visitor waits for has no saving of its own, and is still the most useful line. */
  it("keeps an entry that names an element rather than a saving", () => {
    const [c] = speedCauses(speed([{ id: "largest-contentful-paint-element", title: "Largest element", element: "Hero image" }]));
    expect(c.saving).toBe(null);
    expect(c.detail).toBe("Hero image");
  });

  /** Three, not a build report — the point is the one or two that cost the most. */
  it("shows at most three", () => {
    const many = Array.from({ length: 6 }, (_, i) => ({ id: `a${i}`, title: `A${i}`, savings_ms: 500 }));
    expect(speedCauses(speed(many))).toHaveLength(3);
  });

  it("has nothing to show when Google named no cause", () => {
    expect(speedCauses(speed([]))).toEqual([]);
    expect(speedCauses(null)).toEqual([]);
  });
});

/**
 * ⚠️ THE ONE WAY THE SPEED SECTION CAN MISLEAD: calling a simulation a
 * measurement. `speedIsFieldMeasured` has to agree with `paidLoadSeconds` about
 * WHICH reading is on screen, every time, or the report attributes a throttled
 * Lighthouse run to the owner's real visitors.
 *
 * The live case that prompted this: nomohaus.com showed "Google rates it 55/100"
 * beside "1.1s good", both credited to Google. The 1.1s was genuine field data
 * (verified against the PageSpeed API: loadingExperience came back keyed to the
 * page URL, not an origin fallback). The 55 was one throttled simulation, and it
 * scored 44 on a re-run eleven minutes later.
 */
describe("which reading the verdict rests on", () => {
  const field = (ms) => ({ largest_contentful_paint_ms: ms });

  it("says measured when real visitors answered", () => {
    expect(speedIsFieldMeasured({ paid: { field: field(1072) } })).toBe(true);
    expect(speedIsFieldMeasured({ paid: {}, direct: { field: field(1072) } })).toBe(true);
  });

  it("says simulated when the number came off a lab run", () => {
    expect(speedIsFieldMeasured({ paid: { lab: field(8131) } })).toBe(false);
    expect(speedIsFieldMeasured({ direct: { lab: field(8131) } })).toBe(false);
    expect(speedIsFieldMeasured(null)).toBe(false);
  });

  it("prefers the paid LAB over the direct FIELD, exactly as paidLoadSeconds does", () => {
    // The chain is paid.field, paid.lab, direct.field, direct.lab. A tagged lab
    // run outranks an untagged measurement because the page is bought for ad
    // traffic. If these two ever disagree the label goes on the wrong number.
    const speed = { paid: { lab: field(8131) }, direct: { field: field(1072) } };
    expect(paidLoadSeconds(speed)).toBe(8.1);
    expect(speedIsFieldMeasured(speed)).toBe(false);
  });

  it("agrees with paidLoadSeconds across every shape", () => {
    const shapes = [
      { paid: { field: field(1072) } },
      { paid: { lab: field(8131) } },
      { direct: { field: field(2000) } },
      { direct: { lab: field(3000) } },
      { paid: { field: field(1072) }, direct: { lab: field(9000) } },
      {},
    ];
    for (const speed of shapes) {
      // Whenever there IS a number, the label must be one or the other, never
      // undefined — and no number at all must never claim to be measured.
      const seconds = paidLoadSeconds(speed);
      expect(typeof speedIsFieldMeasured(speed)).toBe("boolean");
      if (seconds == null) expect(speedIsFieldMeasured(speed)).toBe(false);
    }
  });
});
