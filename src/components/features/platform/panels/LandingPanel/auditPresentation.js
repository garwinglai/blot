/**
 * How an audit reads to the owner. Pure functions, no JSX, so the copy is testable on its own.
 *
 * ⚠️ No composite score. Invented weights would be fake rigor and every page would score about the
 * same. The verdict is words, the counts are counts, and the only score shown is Google's, labelled
 * as Google's.
 */

/** The verdict, in the owner's language rather than the enum's. */
const VERDICTS = {
  ready: {
    label: "Ready for paid traffic",
    detail: "Nothing here would waste your budget. Send traffic.",
    tone: "good",
  },
  fix_first: {
    label: "Fix these first",
    detail: "This page can work, but the items below are costing you conversions.",
    tone: "warn",
  },
  not_ready: {
    label: "Don't send paid traffic yet",
    detail: "Something here will waste the budget whatever your targeting and creative do.",
    tone: "bad",
  },
};

const FAILURES = {
  dead: { label: "That page isn't there", tone: "bad" },
  unreachable: { label: "Couldn't open that page", tone: "bad" },
  failed: { label: "The analysis didn't finish", tone: "bad" },
};

/**
 * What the header says. A failed read gets its own presentation rather than an empty verdict,
 * because "your page is fine" and "nobody could open your page" must never look the same.
 */
export function presentVerdict(audit) {
  if (!audit) return null;
  if (audit.status && audit.status !== "ok") {
    const f = FAILURES[audit.status] || FAILURES.failed;
    return { ...f, detail: audit.error || null, failed: true };
  }
  return { ...(VERDICTS[audit.verdict] || VERDICTS.fix_first), failed: false };
}

const SEVERITY_LABEL = { critical: "Critical", important: "Worth fixing", minor: "Minor" };

export function severityLabel(severity) {
  return SEVERITY_LABEL[severity] || SEVERITY_LABEL.important;
}

/**
 * How much work a fix is, so an owner can turn the list into a plan. The labels say how big the
 * job is, not who does it: most owners are on a site builder and may not have a developer.
 */
const EFFORT_LABEL = { quick: "Quick fix", moderate: "Some work", project: "Bigger job" };

export function effortLabel(effort) {
  return EFFORT_LABEL[effort] || EFFORT_LABEL.moderate;
}

/** "2 critical, 4 worth fixing" — the scannable line that replaces a made-up score. */
export function countLine(findings = []) {
  const counts = findings.reduce((acc, f) => {
    acc[f.severity] = (acc[f.severity] || 0) + 1;
    return acc;
  }, {});
  const parts = ["critical", "important", "minor"]
    .filter((s) => counts[s])
    .map((s) => `${counts[s]} ${severityLabel(s).toLowerCase()}`);
  return parts.length ? parts.join(", ") : "Nothing to fix";
}

/**
 * The findings, grouped under their severity, still in one continuous ranking.
 *
 * The list arrives sorted worst-first, so severity is a heading per run of findings rather than a
 * label on every row. An out-of-order severity starts a new group rather than merging.
 *
 * ⚠️ The numbers run straight through the groups, so it stays one ranked to-do list.
 */
export function groupBySeverity(findings = []) {
  const groups = [];
  findings.forEach((finding, i) => {
    const last = groups[groups.length - 1];
    if (last && last.severity === finding.severity) last.items.push({ finding, index: i + 1 });
    else groups.push({ severity: finding.severity, label: severityLabel(finding.severity), items: [{ finding, index: i + 1 }] });
  });
  return groups;
}

/**
 * Where a finding lives on the page, in words the owner can act on.
 *
 * ⚠️ Never show the section number itself. It is an artifact of how the page was photographed, and
 * the owner cannot find "section 4". It exists in the data only to scroll the screenshot.
 */
export function locationLabel(finding) {
  if (!finding?.viewport || !finding.section) return "Applies to the whole page";
  const device = finding.viewport === "both" ? "" : finding.viewport === "desktop" ? " on desktop" : " on mobile";
  return finding.section === 1 ? `Before scrolling${device}` : `Further down the page${device}`;
}

/** True when clicking this finding can scroll the viewer somewhere meaningful. */
export function isLocatable(finding) {
  return !!(finding?.section && finding.viewport);
}

/**
 * Which device's picture to show for a finding.
 *
 * ⚠️ Section numbers restart per device, so a section is only a place once you know its render.
 * 'both' means the problem is true on either, not that the number works on either. It resolves to
 * mobile, where most ad clicks land.
 */
export function shotViewport(finding) {
  if (!finding?.section || !finding.viewport) return null;
  return finding.viewport === "desktop" ? "desktop" : "mobile";
}

/** The caption under a crop: what the owner is looking at, in their words rather than a number. */
export function shotLabel(finding) {
  const device = shotViewport(finding) === "desktop" ? "on desktop" : "on a phone";
  return finding?.section === 1 ? `The first screen, ${device}` : `Further down the page, ${device}`;
}

/**
 * Google's own performance number, or null. Labelled as Google's wherever it renders — presenting a
 * simulated run as what real visitors experienced is the one way this fact can mislead.
 */
export function lighthouseScore(speed) {
  const score = speed?.paid?.lab?.performance_score ?? speed?.direct?.lab?.performance_score;
  return Number.isFinite(score) ? score : null;
}

/**
 * Is the number on screen a MEASUREMENT of real visitors, or a SIMULATION?
 *
 * ⚠️ Mirrors paidLoadSeconds' fallback chain exactly. If the orders drift, the report labels a
 * simulated number as a measurement or the reverse. Do not infer it from whether `field` exists
 * somewhere on the object.
 */
export function speedIsFieldMeasured(speed) {
  if (Number.isFinite(speed?.paid?.field?.largest_contentful_paint_ms)) return true;
  if (Number.isFinite(speed?.paid?.lab?.largest_contentful_paint_ms)) return false;
  if (Number.isFinite(speed?.direct?.field?.largest_contentful_paint_ms)) return true;
  return false;
}

/** The load time a verdict rests on: what a PAID click gets, since that is who the page is bought for. */
export function paidLoadSeconds(speed) {
  const lcp =
    speed?.paid?.field?.largest_contentful_paint_ms
    ?? speed?.paid?.lab?.largest_contentful_paint_ms
    ?? speed?.direct?.field?.largest_contentful_paint_ms
    ?? speed?.direct?.lab?.largest_contentful_paint_ms;
  return Number.isFinite(lcp) ? Math.round(lcp / 100) / 10 : null;
}

/**
 * Where the number came from, in the owner's words.
 *
 * ⚠️ The provenance lives on the reading, not the wrapper. `readSpeed` returns
 * `{paid, direct, stale, ...}` and each of `paid`/`direct` carries its own `source`. `speed.source`
 * is always undefined.
 */
export function speedSource(speed) {
  return speed?.paid?.source || speed?.direct?.source || null;
}

/**
 * Do the two runs of this page actually agree?
 *
 * When the tagged and untagged runs differ by a second or more, one decimal place implies precision
 * the pair does not support, so the headline uses whole seconds and "about".
 */
export function speedIsSteady(speed) {
  const paid = paidLoadSeconds(speed);
  const direct = paidLoadSeconds({ paid: speed?.direct });
  if (paid == null || direct == null) return true;
  return Math.abs(paid - direct) < 1;
}

/** Chrome's own thresholds, so the judgment is Google's rather than one we invented. */
export function speedVerdict(seconds) {
  if (seconds == null) return null;
  if (seconds <= 2.5) return { label: "Good", tone: "good" };
  if (seconds <= 4) return { label: "Needs work", tone: "warn" };
  return { label: "Poor", tone: "bad" };
}

/**
 * What Google measured as the cause, ready to render. Lighthouse names the files and the
 * milliseconds each costs, in the same run the number came from.
 *
 * Capped at three: the point is the one or two that cost the most, not a build report.
 */
export function speedCauses(speed) {
  const ops = speed?.paid?.lab?.opportunities || speed?.direct?.lab?.opportunities || [];
  return ops.slice(0, 3).map((o) => ({
    id: o.id,
    title: o.title,
    // "about 1.2s" — the same rounding the headline uses, for the same reason.
    saving: o.savings_ms ? `about ${(o.savings_ms / 1000).toFixed(1)}s` : null,
    detail: o.element || (o.files?.length ? o.files.join(", ") : null),
  }));
}

/**
 * Whether the tag-appended gap is worth showing at all.
 *
 * ⚠️ The desktop run carries the same tags, which makes it the control. If tags were bypassing a
 * cache, the desktop run would be slow too, so a fast desktop run rules the cache story out.
 *
 * A gap between two runs that speedIsSteady says disagree is noise, not a gap.
 */
export function tagGapWorthShowing(speed) {
  const desktop = paidLoadSeconds({ paid: speed?.desktop });
  // No desktop reading is not evidence against the cache theory, so the line still runs.
  return (desktop == null || desktop > 2.5) && speedIsSteady(speed);
}

/**
 * Whether a slow page is slow because it is HEAVY or because it is HOSTED badly. The desktop
 * reading splits the two: too much on the page for a phone, or a server slow for everybody.
 *
 * ⚠️ The test is whether desktop is actually fine (Chrome's 2.5s line), not whether it is faster.
 * Desktop beats mobile on nearly every page, so a ratio would misread a slow desktop as fine.
 */
export function speedDiagnosis(speed) {
  const phone = paidLoadSeconds(speed);
  const desktop = paidLoadSeconds({ paid: speed?.desktop });
  if (phone == null || desktop == null || phone <= 2.5) return null;
  return desktop <= 2.5
    ? {
      desktop,
      headline: "Slow on phones, fine on a desktop",
      detail: "The page itself is too heavy for a phone's connection. Ask whoever built it to cut what the page loads.",
    }
    : {
      desktop,
      headline: "Slow on both",
      detail: "This is not a phone problem, it is slow for everyone. That points at your hosting, not at the page.",
    };
}

/**
 * The before/after, which is the moment this feature earns itself. Telling someone their page is
 * slow only pays off if they can fix it and see that it worked.
 */
export function speedDelta(current, previous) {
  const now = paidLoadSeconds(current);
  const before = paidLoadSeconds(previous?.speed);
  if (now == null || before == null) return null;
  if (Math.abs(before - now) / (before || 1) < 0.2) return null;
  return { before, now, improved: now < before };
}
