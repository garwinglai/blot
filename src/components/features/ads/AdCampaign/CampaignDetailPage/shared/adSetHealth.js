// Delivery health for an ad set, shared by the table row and the card so both
// read identically. Priority: a Meta-flagged issue, then "Not spending" (set
// Active but $0 spent in the recent window — an active ad set that isn't
// actually delivering), then Meta's learning state. Null when healthy.
//
// `recentSpend` is the ad set's spend over a recent full day (yesterday), passed
// in by the tab so the signal holds no matter which date range is being viewed.
// It's `undefined` until that fetch resolves, so we never flag while loading.

// An ad set younger than this has no prior full day to be "not spending" over,
// so a zero-spend window shouldn't flag it.
const MIN_AGE_MS = 24 * 60 * 60 * 1000;

export function adSetHealth(adset, recentSpend) {
  if (adset.hasIssues) return { label: "Issue", tone: "text-apricot-deep" };
  if (recentSpend === 0 && adset.status === "Active" && isEstablished(adset)) {
    return { label: "Not spending", tone: "text-apricot-deep" };
  }
  // ⚠️ Read learningStatus, not isLearning. isLearning is LEARNING only, so
  // checking it first hid "Learning limited" from every card.
  if (adset.learningStatus === "LEARNING_LIMITED") return { label: "Learning limited", tone: "text-slate" };
  if (adset.learningStatus === "LEARNING") return { label: "Learning", tone: "text-slate" };
  return null;
}

function isEstablished(adset) {
  if (!adset.createdTime) return true;
  const created = new Date(adset.createdTime).getTime();
  if (Number.isNaN(created)) return true;
  return Date.now() - created > MIN_AGE_MS;
}
