import { COMPETITOR_RESEARCH_ENABLED } from "@/lib/ads/research/competitorResearchEnabled";
import { LANDING_PAGE_ENABLED } from "@/lib/ads/landing/landingPageEnabled";
import { isSpeedOnly } from "./leadAuditShape";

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

/**
 * The landing-page row, from whatever the read left behind.
 *
 * ⚠️ ONE FUNCTION FOR THE SAME REASON competitorStep IS ONE. Three places send
 * this event — the live run, the finished-lead replay in the analyze route, and
 * this file's own rebuild — and the replay had already drifted: it said "Landing
 * page read" for weeks after the pre-signup read stopped reading the page and
 * started only measuring it.
 *
 * ⚠️ A MISSING NUMBER IS NOT A FAILED STEP. Google declines to measure some
 * pages from some regions, and the tab still carries the page and the signup
 * wall. `failed` here paints a red triangle that says the step broke, and what
 * actually happened is that one number is absent. Only "we could not open the
 * address at all" is a failure.
 */
export function pageStep(audit) {
  if (!audit) return { step: "page", status: "Couldn't open that page", done: true, failed: true };
  // A lead captured before the pre-signup read was cut back to a measurement
  // still carries a full audit, and its row should say what it actually got.
  if (!isSpeedOnly(audit)) {
    return { step: "page", status: "Landing page read", done: true, failed: audit.status !== "ok" };
  }
  return {
    step: "page",
    status: audit.speed ? "Load time measured" : "Google couldn't measure this one",
    done: true,
  };
}

/**
 * The sub-lists, rebuilt from the row.
 *
 * ⚠️ THE LIVE RUN AND THIS ONE ARE DELIBERATELY NOT IDENTICAL, and the
 * difference is narration versus record. Streaming, the crawl row says
 * "Homepage read", then "3 more pages worth reading", then "Read 3 more pages" —
 * a sequence that only means anything while it is happening. On a reload none of
 * that is recoverable, and none of it is worth recovering: what survives is what
 * was FOUND, which is what the row stores. Both converge on the same last line.
 *
 * ⚠️ DERIVED, NEVER STORED. Writing facts to the lead row would make them a
 * second copy of the brand read that could disagree with it, which is the bug
 * this whole file exists to prevent (see the note at the top).
 */
/**
 * How many of each walled field the read found. Before signup the browser gets
 * only `brand.locked` for Business Context (counts, see leadStore.toPublicBrand);
 * a claimed row still carries the fields. Both have to give the same checklist.
 */
function foundCounts(brand) {
  if (brand?.locked) return brand.locked;
  const len = (v) => (Array.isArray(v) ? v.length : 0);
  return {
    value_props: len(brand?.analysis?.value_props),
    voice_examples: len(brand?.feedstock?.brand_voice_examples),
  };
}

function crawlFacts(brand) {
  const out = [];
  const pages = brand?.pages_read;
  if (pages) out.push({ key: "more", count: pages, text: pages === 1 ? "page read" : "pages read" });
  if (brand?.analysis?.colors?.length) out.push({ key: "colors", text: "Brand colours picked up" });
  if (brand?.analysis?.detected_fonts?.length) {
    const n = brand.analysis.detected_fonts.length;
    out.push({ key: "fonts", count: n, text: n === 1 ? "font" : "fonts" });
  }
  return out;
}

function analysisFacts(brand) {
  const a = brand?.analysis;
  const found = foundCounts(brand);
  const out = [];
  if (a?.business_name) out.push({ key: "name", text: a.business_name });
  if (found.value_props) {
    const n = found.value_props;
    out.push({ key: "props", count: n, text: n === 1 ? "value prop" : "value props" });
  }
  if (a?.target_audience) out.push({ key: "audience", text: "Audience described" });
  const voice = found.voice_examples;
  if (voice) out.push({ key: "voice", count: voice, text: voice === 1 ? "voice example" : "voice examples" });
  return out;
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
      facts: crawlFacts(brand),
    },
    {
      step: "analysis",
      status: brand ? "Brand profile ready" : "Couldn't read your site",
      done: true,
      failed: !brand,
      facts: analysisFacts(brand),
    },
    {
      step: "industry",
      status: industry || "Industry needs your confirmation",
      done: true,
      failed: !brand,
    },
    // ⚠️ OMITTED WHEN THE FEATURE IS OFF, or a reloaded lead rebuilds a row the
    // checklist no longer draws and the two disagree about how many steps ran.
    // A lead captured while landing pages were on still carries `audit`, and
    // this is what stops that row reappearing for it after a refresh.
    ...(LANDING_PAGE_ENABLED ? [pageStep(audit)] : []),
    ...(COMPETITOR_RESEARCH_ENABLED ? [competitorStep(lead.competitors)] : []),
  ];
}
