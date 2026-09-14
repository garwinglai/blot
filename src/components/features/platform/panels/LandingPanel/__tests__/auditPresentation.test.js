import { describe, it, expect } from "vitest";
import {
  presentVerdict, countLine, locationLabel, isLocatable, effortLabel,
  shotViewport, shotLabel, speedDiagnosis, groupBySeverity, tagGapWorthShowing, speedCauses,
  lighthouseScore, paidLoadSeconds, speedVerdict, speedDelta, speedSource, speedIsSteady,
  speedIsFieldMeasured,
} from "../auditPresentation";

describe("a failed read never looks like a clean page", () => {
  // "Your page is fine" and "nobody could open your page" must never look the same.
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

  /** Both viewports are stored and served, so a finding on either device is locatable. */
  it("is clickable whenever a finding names a device and a place on it", () => {
    expect(isLocatable({ viewport: "desktop", section: 2 })).toBe(true);
    expect(isLocatable({ viewport: "mobile", section: 2 })).toBe(true);
    expect(isLocatable({ viewport: "both", section: 2 })).toBe(true);
    expect(isLocatable({ viewport: "mobile", section: 0 })).toBe(false);
    expect(isLocatable({ section: 2 })).toBe(false);
  });
});

/** Section numbers restart per device, so the wrong device shows the wrong part of the page. */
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

/** The desktop reading tells a heavy page (whoever built it) from slow hosting (the host). */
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

  /** A ratio gets this wrong: 3.2s on a desktop is itself slow by Chrome's 2.5s line. */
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

/** The provenance lives on `speed.paid.source`, not `speed.source`. */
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

  // Quoting "4.4s" to a tenth implies a precision this pair does not support.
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
    // Says how big the job is, not who does it.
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

/** Severity is a heading per run of findings, not a label on every row. */
describe("findings group under their severity", () => {
  const f = (severity, action) => ({ severity, action, section: 0 });

  it("collapses a run into one group", () => {
    const groups = groupBySeverity([f("important", "a"), f("important", "b"), f("minor", "c")]);
    expect(groups.map((g) => g.severity)).toEqual(["important", "minor"]);
    expect(groups[0].items).toHaveLength(2);
  });

  /** One ranked to-do list. Restarting at 1 per group would split the priority order. */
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
 * The desktop run carries the same tracking tags, so it is the control for the cache story. A fast
 * desktop run rules out tags bypassing a cache.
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

  /** A gap between two runs that disagree is noise, and would contradict speedIsSteady's "about". */
  it("drops it when the two mobile runs disagree by more than a second", () => {
    expect(tagGapWorthShowing(trio(7.2, 4.1, 6.9))).toBe(false);
  });
});

/** Causes come from Lighthouse, per file, in the same run the number came from. */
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
 * `speedIsFieldMeasured` must agree with `paidLoadSeconds` about which reading is on screen, or the
 * report attributes a throttled Lighthouse run to the owner's real visitors.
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
      // The label is always a boolean, and no number never claims to be measured.
      const seconds = paidLoadSeconds(speed);
      expect(typeof speedIsFieldMeasured(speed)).toBe("boolean");
      if (seconds == null) expect(speedIsFieldMeasured(speed)).toBe(false);
    }
  });
});
