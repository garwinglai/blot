/**
 * The Campaigns panel's own view — which part of ONE campaign the owner is
 * looking at, in the flat shape the trail stores as a place's `view`.
 *
 * ⚠️ WHY THIS EXISTS. A place was panel + panelData, and panelData holds the
 * campaign id but nothing about what is open inside it. So the whole campaign —
 * the brief's Campaign / Strategy / Ad sets / Ads / Launch review, and a live
 * campaign's Campaign / Ad sets / Ads / Creatives / Report / Setup — was a
 * single place, and Back walked straight out of the campaign the owner was
 * still working in. Publishing this makes each of those a step of its own,
 * exactly as an Ad Library search is (see AdLibraryTab).
 *
 * Pure so the wording and the identity are testable without a React tree, and
 * kept beside panelTrail because `viewKey` there decides what counts as the
 * same place — every key returned here is part of that identity except `label`.
 */

// The draft brief's builder rail. `plan` is the tree's root, which is what
// useBuilderNode's `{ kind: "campaign" }` node maps to and what a null step
// falls back to (defaultViewedStep), so the two never disagree.
const DRAFT_STEP_LABELS = {
  plan: "Campaign",
  strategy: "Strategy",
  adsets: "Ad sets",
  creative: "Ads",
  launch: "Launch review",
};

// A live campaign's sub-views, under the Campaign tab.
const LIVE_VIEW_LABELS = {
  campaign: "Campaign",
  adsets: "Ad sets",
  ads: "Ads",
  assets: "Creatives",
};

// The live campaign's own tabs. `campaign` is absent on purpose: it is the one
// tab that has sub-views, so it is labelled by whichever of those is open.
const TAB_LABELS = {
  report: "Report",
  setup: "Campaign Setup",
};

// A rail index from the URL. Anything that is not a whole, non-negative number
// is the first pane, which is what useBuilderNode falls back to.
const indexOf = (n) => (Number.isInteger(n) && n >= 0 ? n : 0);

/**
 * @param {object} at
 * @param {string} at.tab        live campaign tab: campaign | report | setup
 * @param {string} at.view       live sub-view: campaign | adsets | ads | assets
 * @param {string|null} at.step  draft builder step, null meaning its root
 * @param {boolean} at.showBrief true while the draft brief is what renders
 * @param {number} at.adset      ?adset= — which ad set pane, drafts only
 * @param {number} at.ad         ?ad= — which ad pane, drafts only
 * @returns {object} a flat view: its keys are the place's identity, `label` is
 *                   the words the back/forward dock puts on the button.
 */
export function campaignView({ tab, view, step, showBrief, adset, ad } = {}) {
  if (showBrief) {
    const s = DRAFT_STEP_LABELS[step] ? step : "plan";
    // ⚠️ Only the index the open step actually shows. Carrying both would make
    // "which ad set is selected" part of the identity of every Ads pane, so
    // stepping back would land the owner on a pane they never opened.
    if (s === "adsets") {
      const i = indexOf(adset);
      return { step: s, adset: i, label: `Ad set ${i + 1}` };
    }
    if (s === "creative") {
      const i = indexOf(ad);
      return { step: s, ad: i, label: `Ad ${i + 1}` };
    }
    return { step: s, label: DRAFT_STEP_LABELS[s] };
  }

  const t = TAB_LABELS[tab] ? tab : "campaign";
  if (t !== "campaign") return { tab: t, label: TAB_LABELS[t] };

  const v = LIVE_VIEW_LABELS[view] ? view : "campaign";
  return { tab: t, view: v, label: LIVE_VIEW_LABELS[v] };
}
