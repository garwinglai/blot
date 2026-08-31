/**
 * The checklist, rebuilt from the row instead of replayed from a stream.
 *
 * ⚠️ A RELOAD USED TO RE-RUN THE WHOLE NARRATION. The checklist rendered only
 * from NDJSON progress events, so a refresh started with five empty rows, opened
 * a request, and watched them tick in again — on an analysis that had finished
 * minutes earlier. The work was correctly not repeated (the route short-circuits
 * on a finished lead), but the PICTURE of the work was, which is
 * indistinguishable from the real thing to the person watching it.
 *
 * ⚠️ AND ONE ROW NEVER FINISHED. That replay predates the competitor step and
 * never learned to send it, so "Finding who else advertises here" sat pending
 * forever on a completed analysis. Deriving from the row makes that class of bug
 * impossible: there is no second list of what happened to keep in sync.
 *
 * ⚠️ PURE, AND IT REPORTS FAILURE HONESTLY. A half that came back empty renders
 * as failed rather than as done, because a tab that is missing needs a reason
 * next to it — see the note in AnalysisChecklist about not dropping the row.
 */

export function progressFromLead(lead) {
  if (!lead || lead.stage !== "done") return [];

  const brand = lead.brand || null;
  const audit = lead.audit || null;
  const competitors = lead.competitors?.brands?.length || 0;
  const industry = brand?.analysis?.industry;
  const pages = brand?.pages_read;

  return [
    {
      step: "crawl",
      status: pages ? `Read ${pages} ${pages === 1 ? "page" : "pages"}` : "Read your website",
      done: true,
      failed: !brand,
    },
    {
      step: "analysis",
      status: brand ? "Brand profile ready" : "Couldn't read your site",
      done: true,
      failed: !brand,
    },
    {
      step: "industry",
      status: industry || "Industry needs your confirmation",
      done: true,
      failed: !brand,
    },
    {
      step: "page",
      status: audit ? "Landing page read" : "Couldn't read that page",
      done: true,
      failed: !audit,
    },
    {
      step: "competitors",
      status: competitors
        ? `Found ${competitors} ${competitors === 1 ? "competitor" : "competitors"}`
        : "No competitor ads found",
      done: true,
      failed: !competitors,
    },
  ];
}
