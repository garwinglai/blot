/**
 * How an audit reads to the owner. Pure functions, no JSX, so the copy is testable on its own.
 *
 * ⚠️ THERE IS NO SCORE HERE AND THERE MUST NOT BE ONE. A composite 0-100 would be normalized
 * factors multiplied by weights we invented — fake rigor with no empirical basis, and it collapses
 * to every page scoring about the same, which teaches the owner to ignore it. The verdict is words,
 * the counts are counts, and the only number presented is Google's own, labelled as Google's.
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
 * How much work it is for them. The axis that turns a list of complaints into a plan: an owner
 * deciding what to do before lunch needs to know which of these is a copy edit and which is a
 * developer's afternoon. It is what an agency tells you and a checker does not.
 */
// ⚠️ "NEEDS A DEVELOPER" ASSUMED SOMETHING ABOUT THE READER THAT IS USUALLY WRONG. Most people
// running their own ads are on Shopify, Wix or a funnel builder, or the site was built by someone
// they no longer talk to. The useful half of this label is HOW BIG the job is; who does it is not
// ours to assert.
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
 * ⚠️ SEVERITY BELONGS TO A RUN OF FINDINGS, NOT TO EACH ONE. Printed per row it said "Worth fixing"
 * four times in five, which spends the start of every line — where the eye lands — on the least
 * informative word in it, and pushes the thing the owner came to read to the right. Ranged right
 * instead, it sat at a ragged margin and drifted away from the title it qualified.
 *
 * The list is ALREADY sorted worst-first, so the only thing a per-row label ever told anyone was
 * where one severity ends and the next begins. A heading says that once and says it better.
 *
 * ⚠️ THE NUMBERS RUN STRAIGHT THROUGH THE GROUPS. It stays one ranked to-do list — restarting at 1
 * under each heading would turn a priority order into three unrelated lists.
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
 * ⚠️ NEVER SHOW THE SECTION NUMBER ITSELF. It is an artifact of how the page was photographed; the
 * owner has never seen one and cannot find "section 4". It survives in the data purely so clicking
 * the row can scroll the screenshot there.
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
 * ⚠️ SECTION NUMBERS RESTART PER DEVICE, so a section is only a place once you know which render it
 * was counted on. 'both' is genuinely ambiguous — it means the problem is true on either, not that
 * the number works on either — and mobile is the right resolution because that is where nearly
 * every ad click lands and where the model does most of its counting.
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
 * ⚠️ IT MIRRORS paidLoadSeconds' FALLBACK CHAIN EXACTLY, AND HAS TO. The two
 * answer halves of one question — "how fast" and "how do we know" — and if the
 * orders ever drift, the report labels a simulated number as a measurement or
 * the reverse. That is the single way this section can mislead, which is why the
 * chain is written out again rather than inferred from whether `field` exists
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
 * ⚠️ THE PROVENANCE LIVES ON THE READING, NOT ON THE WRAPPER. `readSpeed` returns
 * `{paid, direct, stale, ...}` and each of `paid`/`direct` carries its own `source`. The first
 * version of this panel read `speed.source`, which is always undefined — so a line reading "one
 * simulated mobile run (no real-visitor data for this page or this site yet)" never rendered, and a
 * Lighthouse PREDICTION was shown to the owner as a measurement of their real visitors.
 */
export function speedSource(speed) {
  return speed?.paid?.source || speed?.direct?.source || null;
}

/**
 * Do the two runs of this page actually agree?
 *
 * ⚠️ WHEN THEY DO NOT, ONE DECIMAL PLACE IS A LIE. blot.dev measured 4.4s tagged and 5.8s untagged
 * in the same pass. Quoting "4.4s" to a tenth implies a precision the pair does not support, and an
 * owner who re-runs it and sees 5.8s stops believing the whole report. Whole seconds and an honest
 * "about" cost nothing and survive the re-run.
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
 * What Google measured as the cause, ready to render.
 *
 * ⚠️ THE REPORT SHOWED A NUMBER AND NO CAUSE, so "your page takes 7 seconds" was the end of the
 * section and the owner's next move was to go and work out why themselves. Lighthouse names the
 * actual files and the milliseconds each one costs, in the same response the number came from — we
 * were storing that and not drawing it.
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
 * ⚠️ THE DESKTOP RUN CARRIES THE SAME TAGS, WHICH MAKES IT THE CONTROL. Live on blot.dev: 7.2s on a
 * phone with tags, 4.1s typed directly, 1.3s on a DESKTOP WITH THE SAME TAGS. If tracking tags were
 * bypassing a cache, the desktop run would be slow too — it was the fastest of the three. The panel
 * showed the cache paragraph anyway.
 *
 * ⚠️ AND A GAP BETWEEN TWO DISAGREEING RUNS IS NOT A GAP. speedIsSteady already knows this domain
 * swings seconds between identical runs, which is why the headline reads "about 7s". Quoting a
 * precise 3.1s difference underneath it contradicted the caution directly above it.
 */
export function tagGapWorthShowing(speed) {
  const desktop = paidLoadSeconds({ paid: speed?.desktop });
  // No desktop reading is not evidence against the cache theory, so the line still runs.
  return (desktop == null || desktop > 2.5) && speedIsSteady(speed);
}

/**
 * Whether a slow page is slow because it is HEAVY or because it is HOSTED badly.
 *
 * ⚠️ ONE NUMBER CANNOT TELL THE OWNER WHO TO CALL. "Your page takes 4.4 seconds" is true and
 * useless: the fix is either "there is too much on it for a phone" (a designer, a developer, an
 * image) or "your server is slow for everybody" (a host). The desktop reading, which costs nothing
 * because it rides the same batch of requests, splits those apart.
 *
 * ⚠️ THE TEST IS WHETHER DESKTOP IS ACTUALLY FINE, NOT WHETHER IT IS FASTER. Desktop beats mobile
 * on nearly every page, so a ratio would call 4.4s-against-3.2s a phone problem when 3.2s is itself
 * slow. Chrome's own 2.5s line, the same one the verdict above uses.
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
