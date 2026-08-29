/**
 * The two places a stored page read has to reach after the analysis is written: the report's own
 * landing-page line, and the individual cards that came out of it.
 *
 * ⚠️ BOTH ARE ABOUT ONE ID. `landing_page_audits.id` is what turns a sentence about a page into a
 * button that opens the read behind it — in the report, and in the chat the owner opens from a card
 * (assembleLandingContext loads the findings from it). Everything else on these objects can be
 * re-derived; the id cannot.
 *
 * Pure, and their own module so they are testable without dragging analyzeCampaign's Meta,
 * Firecrawl and billing imports into a unit test.
 */

import { destinationKey } from "./landingPage";

/**
 * How many findings the report itself spells out. The list is already ranked worst-money-first, so a
 * cap costs the least important ones — and a report column is not the place for a fourteen-item
 * backlog. Anything past this is one click away in the panel, and the count says how many there are.
 */
const REPORT_FINDINGS = 6;

/**
 * The landing pages this run read, as the report needs them.
 *
 * ⚠️ THE FINDINGS THEMSELVES TRAVEL, NOT JUST THE COUNTS. The first version carried "4 things to
 * fix" and a button, which asks the owner to leave a report they are mid-way through reading to
 * learn what four things — for what turns out to be four short lines. The report is where they
 * decide; the panel is where they go deeper (each finding located on a screenshot of their own page,
 * the speed measurement, what is already working). So the ACTION and the WHY ride here, and the
 * step-by-step `fix` stays behind the button.
 *
 * A read that failed to store is dropped rather than rendered as a button that opens nothing — the
 * page still reaches the owner, through the advisory the analysis wrote about it.
 */
export function toReportLandingPages(landingPages = []) {
  return (landingPages || [])
    .filter((lp) => lp?.readable && lp.row?.id)
    .map((lp) => {
      const findings = lp.audit?.findings || [];
      return {
        url: lp.url,
        audit_id: lp.row.id,
        verdict: lp.audit?.verdict || null,
        page_type: lp.audit?.page_type || null,
        // The read's own three sentences: what it makes of the page and what it would do first.
        summary: lp.audit?.summary || null,
        finding_count: findings.length,
        critical_count: findings.filter((f) => f.severity === "critical").length,
        // `action` is the scannable instruction (under 60 chars by schema) and `issue` the one
        // sentence of why. `fix` — the paragraph of how — is deliberately left in the panel.
        findings: findings.slice(0, REPORT_FINDINGS).map((f) => ({
          action: f.action || f.issue || null,
          issue: f.issue || null,
          severity: f.severity || "important",
          effort: f.effort || "moderate",
        })),
        // How many things the page is getting RIGHT. A number, not the list: it is reassurance, and
        // the sentences behind it are worth a click but not a column.
        working_count: (lp.audit?.working || []).length,
        // Which funnel step this page is being blamed for, and whether the read is fresh. Both are
        // facts the owner should see beside a verdict rather than have to infer from its tone.
        weak_stage: lp.weak_stage || null,
        analyzed_at: lp.row.created_at || null,
        reused: !!lp.reused,
      };
    });
}

/**
 * Link each page advisory back to the read it came from.
 *
 * ⚠️ RESOLVED HERE, NOT ASKED OF THE MODEL. The model names the page (`page_url`), which is a thing
 * it can know; the audit's row id is not, and asking for it would invite an invented UUID that
 * renders a button opening nothing. Matched on the same canonical key the store dedupes on, so a
 * trailing slash or a tracking param cannot break the link.
 */
export function stampPageAudits(advisories = [], landingPages = []) {
  const byPage = auditsByPage(landingPages);
  return (advisories || []).map((a) => {
    const id = a.page_url ? byPage.get(destinationKey(a.page_url)) : null;
    return id ? { ...a, page_audit_id: id } : a;
  });
}

function auditsByPage(landingPages = []) {
  return new Map(
    (landingPages || []).filter((lp) => lp?.row?.id && lp.url).map((lp) => [destinationKey(lp.url), lp.row.id]),
  );
}

/**
 * Give an ALREADY-OPEN page card the read this run did of its page.
 *
 * ⚠️ WITHOUT THIS, THE CARDS THAT NEED IT MOST NEVER GET IT. A page fix persists on the owner's
 * board until they do it — that is the point of the worklist — and a re-emitted advisory is
 * re-ranked in place, never re-inserted, so `stampPageAudits` only ever reaches brand-new cards.
 * Verified on garwing@blot.dev: two open page cards from an earlier run, both still the top items
 * on the board, both stranded with `page_audit_id: null` and no way to ever acquire one.
 *
 * Only fills a GAP — a card that already carries an id keeps it, so an older card stays pointed at
 * the read it was actually written from rather than being repointed at today's.
 *
 * @param {Array} openRows  analysis_ledger rows ({ id, signal_data }) still open on the board
 * @param {Array} landingPages  this run's reads
 * @returns {Array} [{ id, signal_data }] — only the rows that need writing
 */
export function pageAuditPatches(openRows = [], landingPages = []) {
  const byPage = auditsByPage(landingPages);
  if (!byPage.size) return [];
  const patches = [];
  for (const row of openRows || []) {
    const sd = row?.signal_data || {};
    if (!sd.page_url || sd.page_audit_id || !row.id) continue;
    const id = byPage.get(destinationKey(sd.page_url));
    if (id) patches.push({ id: row.id, signal_data: { ...sd, page_audit_id: id } });
  }
  return patches;
}
