import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";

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
 * ⚠️ PURE, AND IT REPORTS FAILURE HONESTLY. A half that never landed renders as
 * failed rather than as done, because a tab that is missing needs a reason next
 * to it — see the note in AnalysisChecklist about not dropping the row. "Failed"
 * means the work did not happen, though, not that it came back with nothing:
 * see competitorStep below for where those two got confused.
 */

/**
 * The competitor row, from whatever the search left behind.
 *
 * ⚠️ THERE ARE THREE OUTCOMES HERE, NOT TWO, AND COLLAPSING THEM TO "found /
 * failed" IS WHAT PUT A WARNING TRIANGLE AND "finding who else advertises here
 * failed" ON A SEARCH THAT WORKED PERFECTLY. Seven terms went out, fifty-seven
 * advertisers came back, one cleared the bar, and reporting none was the correct
 * call — nothing failed. The three are:
 *
 *   brands   the search ran and found competitors
 *   no rows  the search ran and found none — an ANSWER, and the tab says so
 *   null     the search could not be run at all — the only real failure
 *
 * ⚠️ ONE FUNCTION BECAUSE THREE PLACES SEND THIS EVENT: the live run, the
 * finished-lead replay in the analyze route, and this file's own rebuild. Two of
 * them had already drifted once.
 */
export function competitorStep(competitors) {
  const found = competitors?.brands?.length || 0;
  if (found) {
    return {
      step: "competitors",
      status: `Found ${found} ${found === 1 ? "competitor" : "competitors"}`,
      done: true,
    };
  }
  if (competitors) {
    const terms = competitors.keywords?.length || 0;
    return {
      step: "competitors",
      status: terms
        ? `Searched ${terms} ${terms === 1 ? "term" : "terms"}, no one is advertising`
        : "No one here is advertising",
      done: true,
    };
  }
  return { step: "competitors", status: "Couldn't search for competitors", done: true, failed: true };
}

export function progressFromLead(lead) {
  if (!lead || lead.stage !== "done") return [];

  const brand = lead.brand || null;
  const audit = lead.audit || null;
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
    // ⚠️ OMITTED WHEN THE FEATURE IS OFF, or a reloaded lead rebuilds a row the
    // checklist no longer draws and the two disagree about how many steps ran.
    ...(COMPETITOR_RESEARCH_ENABLED ? [competitorStep(lead.competitors)] : []),
  ];
}
