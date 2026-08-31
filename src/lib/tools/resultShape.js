/**
 * The one shape all three free tools return, and how it is put into words.
 *
 * ⚠️ ONE SHAPE, THREE TOOLS, ONE RENDERER, ONE EMAIL. It is not a coincidence
 * that a page read, an ad read and a campaign read all come out as "here is what
 * I make of it, here is what to change, here is what is already right" — that is
 * what an analyst produces about anything. Letting each tool invent its own shape
 * would buy nothing and cost three renderers, three email templates and three
 * different ideas of what a finding is.
 *
 * ⚠️ THE SHAPE IS auditLandingPage'S, ADOPTED RATHER THAN INVENTED. That engine
 * shipped first and its schema has already been through the arguments (severity
 * levels, an `action` headline over a `fix` detail, no invented score). The other
 * two tools conform to it, not the other way round.
 *
 * ```
 * { status, verdict, summary, findings[{ issue, fix, action, severity }],
 *   working[], business, ...tool-specific extras }
 * ```
 */

/**
 * ⚠️ THREE TOKENS, NOT PROSE, AND CERTAINLY NOT A SCORE.
 *
 * A number out of 100 would be invented rigor — there is nothing to divide by
 * (see feedback_no_invented_scores) — and a free-text verdict cannot be styled,
 * counted or compared. Three states is the smallest set that answers the only
 * question anyone actually has: can I run this, or not yet.
 */
export const VERDICTS = ["ready", "fix_first", "not_ready"];

/**
 * ⚠️ ONE TOKEN SET, THREE VOCABULARIES, AND THE VOCABULARIES ARE NOT
 * INTERCHANGEABLE. "Ready" is the right word for a landing page nobody has sent
 * traffic to and the wrong word for a campaign that has been running for three
 * weeks — telling an owner their live campaign is "ready" reads as though Blot
 * did not notice it was already spending. Same three states, said the way each
 * situation actually says them.
 */
const VERDICT_WORDS = {
  landing_page: {
    ready: { label: "Ready for paid traffic", tone: "good" },
    fix_first: { label: "Fix these before you spend more", tone: "warn" },
    not_ready: { label: "Don't send paid traffic here yet", tone: "bad" },
  },
  ad: {
    ready: { label: "Good to run", tone: "good" },
    fix_first: { label: "Worth fixing before it goes live", tone: "warn" },
    not_ready: { label: "This one won't earn its spend", tone: "bad" },
  },
  campaign: {
    ready: { label: "On track, leave it alone", tone: "good" },
    fix_first: { label: "Fixable, and worth fixing now", tone: "warn" },
    not_ready: { label: "Something structural is wrong", tone: "bad" },
  },
};

const FALLBACK = { label: "Read complete", tone: "warn" };

/** How this tool says this verdict. */
export function presentVerdict(tool, verdict) {
  return VERDICT_WORDS[tool]?.[verdict] || FALLBACK;
}

export const SEVERITIES = ["critical", "important", "minor"];

/**
 * ⚠️ THE PRODUCT'S WORDS, CHARACTER FOR CHARACTER, AND THEY USED TO DIFFER. This
 * said Critical / Important / Worth doing while the Landing Page panel said
 * Critical / Worth fixing / Minor — so the free page read and the same read
 * inside the app graded the same finding with two different vocabularies, and a
 * "minor" in one product was a "worth doing" in the other. The panel's set wins
 * because it is the one a paying customer sees every day.
 *
 * ⚠️ AND "Worth doing" WAS THE WORSE WORD ANYWAY. It sat on the LEAST urgent
 * tier while reading as an endorsement, so the bottom of every list looked like
 * a recommendation and the middle tier had nothing left to escalate to.
 *
 * Kept in sync with severityLabel in LandingPanel/auditPresentation.js.
 */
export const SEVERITY_WORDS = {
  critical: "Critical",
  important: "Worth fixing",
  minor: "Minor",
};

/**
 * "2 critical, 4 worth fixing" — the scannable line that replaces a made-up
 * score, in the same construction the signed-in report uses.
 */
export function countLine(findings = []) {
  const counts = countBySeverity(findings);
  const parts = SEVERITIES.filter((s) => counts[s]).map((s) => `${counts[s]} ${SEVERITY_WORDS[s].toLowerCase()}`);
  return parts.length ? parts.join(", ") : "Nothing to fix";
}

const SEVERITY_RANK = { critical: 0, important: 1, minor: 2 };

/** Worst first. A list that opens on a nice-to-have buries the thing that matters. */
export function sortFindings(findings) {
  return [...(findings || [])].sort(
    (a, b) => (SEVERITY_RANK[a?.severity] ?? 3) - (SEVERITY_RANK[b?.severity] ?? 3),
  );
}

/** How many of each, for the summary line. */
export function countBySeverity(findings) {
  return (findings || []).reduce((acc, f) => {
    const key = SEVERITIES.includes(f?.severity) ? f.severity : "minor";
    acc[key] = (acc[key] || 0) + 1;
    return acc;
  }, {});
}

/**
 * A verdict derived from the findings, for a model that did not give one.
 *
 * ⚠️ THE FALLBACK IS DELIBERATELY PESSIMISTIC. Anything critical is not ready,
 * and two or more important problems is not "ready" either. A read that defaults
 * to "looks fine" when its own output says otherwise is worse than no read.
 */
export function deriveVerdict(findings) {
  const counts = countBySeverity(findings);
  if (counts.critical) return "not_ready";
  if ((counts.important || 0) >= 2) return "fix_first";
  if (counts.important) return "fix_first";
  return "ready";
}

/**
 * Everything downstream of an analysis assumes these keys exist. One place
 * guarantees it, so a renderer never has to ask whether `findings` is an array.
 */
export function normalizeResult(tool, raw = {}) {
  const findings = sortFindings(
    (Array.isArray(raw.findings) ? raw.findings : []).filter((f) => f && f.issue),
  );
  const verdict = VERDICTS.includes(raw.verdict) ? raw.verdict : deriveVerdict(findings);
  return {
    ...raw,
    tool,
    status: raw.status || "ok",
    verdict,
    summary: raw.summary || null,
    findings,
    working: (Array.isArray(raw.working) ? raw.working : []).filter(Boolean),
  };
}
