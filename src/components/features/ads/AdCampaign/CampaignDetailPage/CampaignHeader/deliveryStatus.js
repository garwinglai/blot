const EFFECTIVE_STATUS_LABELS = {
  ACTIVE: "Delivering",
  PAUSED: "Paused",
  DELETED: "Deleted",
  ARCHIVED: "Archived",
  PENDING_REVIEW: "Pending review",
  DISAPPROVED: "Disapproved",
  PREAPPROVED: "Preapproved",
  PENDING_BILLING_INFO: "Billing issue",
  CAMPAIGN_PAUSED: "Campaign paused",
  ADSET_PAUSED: "Ad set paused",
  IN_PROCESS: "Processing",
  WITH_ISSUES: "Has issues",
};

export function getDeliveryReason(effectiveStatus, hasIssues, issuesInfo) {
  if (hasIssues && issuesInfo?.length > 0) {
    const issue = issuesInfo[0];
    return issue.error_summary || issue.error_message || "Campaign has delivery issues";
  }
  if (effectiveStatus && effectiveStatus !== "ACTIVE") {
    return EFFECTIVE_STATUS_LABELS[effectiveStatus] || effectiveStatus;
  }
  return null;
}

// Per-effective-status copy for the detail-view banner — a plain-language
// headline + what to do. Keyed by Meta effective_status for a campaign whose
// configured status is ACTIVE (i.e. the user meant for it to run).
const EFFECTIVE_STATUS_ALERTS = {
  ADSET_PAUSED: {
    tone: "amber",
    title: "Active but not spending",
    detail:
      "You set this campaign to active, but it isn't delivering because its ad set (where the budget lives) is paused. Turn the ad set back on to resume spending.",
  },
  PENDING_REVIEW: {
    tone: "amber",
    title: "In review, not delivering yet",
    detail:
      "Meta is reviewing this campaign. It starts delivering once approved, usually within 24 hours.",
  },
  IN_PROCESS: {
    tone: "amber",
    title: "Still setting up",
    detail: "Meta is finishing setup for this campaign. Delivery starts once it's ready.",
  },
  DISAPPROVED: {
    tone: "red",
    title: "Rejected by Meta",
    detail:
      "Meta disapproved this campaign, so it isn't delivering. Fix the flagged policy issue and resubmit.",
  },
  PENDING_BILLING_INFO: {
    tone: "red",
    title: "Billing issue",
    detail: "Add or update a payment method in Meta to start delivering.",
  },
  CAMPAIGN_PAUSED: {
    tone: "amber",
    title: "Active but not spending",
    detail:
      "This campaign is set to active but Meta has it paused, so it isn't delivering. Resume it in Meta to start spending again.",
  },
};

/**
 * The single "why isn't this delivering" alert for the campaign detail view.
 * Checks the account block first (it stops every campaign), then Meta's flagged
 * issues, then an effective-status that disagrees with the user's ACTIVE intent.
 * Returns null when the campaign is delivering, or was paused on purpose.
 */
// A campaign younger than this has no prior full day to be "not spending" over.
const MIN_AGE_MS = 24 * 60 * 60 * 1000;

function isEstablished(campaign, now = Date.now()) {
  if (!campaign.createdTime) return true;
  const created = new Date(campaign.createdTime).getTime();
  if (Number.isNaN(created)) return true;
  return now - created > MIN_AGE_MS;
}

/**
 * The campaign's own status word: what the pill and the dot say.
 *
 * A paused campaign that has never gone live (no `wentLiveAt`) reads as "In Meta
 * drafts"; one that ran and stopped reads as "Paused". The `campaign` object is
 * Meta-derived (status "Paused"/"Active") for live campaigns and the DB row
 * (lowercase status) in the Plan-panel brief, so handle both casings.
 *
 * ⚠️ DISPLAY ONLY. This is delivery — what Meta is doing right now. The
 * start/stop button must NOT read it: a campaign in Meta's review queue lands
 * here as "draft", which offers no action, so keying the button on this took the
 * stop control away for the whole review window. The button reads controlKeyFor,
 * which is the switch the owner set.
 *
 * ⚠️ "IDLE" IS AN ACCUSATION, NOT A NEUTRAL STATE. It means "Meta says this is
 * running and it is charging you nothing", which points at a broken campaign —
 * budget pulled, payment failed, every ad rejected. So it is only said when
 * that is actually known to be true. Two cases are NOT that, and both used to
 * land on it anyway:
 *
 *   - The spend check failed. Not knowing whether a campaign is spending is not
 *     the same as knowing it isn't, and only one of those is worth alarming
 *     someone about.
 *   - The campaign only just went live. A campaign switched on ten minutes ago
 *     has spent nothing because Meta has not started delivering yet, which is
 *     the normal opening of every campaign's life, not a fault. It gets the same
 *     24-hour grace the "Active but not spending" banner already gives it, so
 *     the pill and the banner cannot contradict each other.
 *
 * @param {object} campaign
 * @param {string|null} wentLiveAt — when the owner switched it on. Preferred
 *   over createdTime for the grace window: a campaign built last week and
 *   switched on a minute ago has had a minute, not a week.
 * @param {number} now — injectable for tests.
 */
export function statusKey(campaign, wentLiveAt, now = Date.now()) {
  if (!campaign) return "draft";
  if (campaign.status === "Active") {
    return isConfirmedNotSpending(campaign, wentLiveAt, now) ? "idle" : "live";
  }
  if (campaign.status === "Paused") return wentLiveAt ? "paused" : "in_meta_drafts";
  const s = (campaign.status || "").toLowerCase();
  if (s === "paused") return wentLiveAt ? "paused" : "in_meta_drafts";
  return s || "draft";
}

function isConfirmedNotSpending(campaign, wentLiveAt, now) {
  if (campaign.isSpending) return false;
  // Couldn't check. Say the campaign is live, which is what Meta told us, rather
  // than inventing a problem out of a failed request.
  if (campaign.spendStatusUnknown) return false;

  const startedAt = wentLiveAt || campaign.createdTime;
  if (!startedAt) return isEstablished(campaign, now);
  const started = new Date(startedAt).getTime();
  if (Number.isNaN(started)) return isEstablished(campaign, now);
  return now - started > MIN_AGE_MS;
}

export function resolveDeliveryAlert(campaign, accountStatus, recentSpend) {
  if (!campaign) return null;

  if (accountStatus && accountStatus.canDeliver === false) {
    return {
      tone: "red",
      title: accountStatus.deliveryIssue || "Ad account can't deliver",
      detail: accountStatus.isSpendLimitReached
        ? "Your ad account hit its spend limit, so none of your campaigns are delivering. Raise or remove the limit in Meta to resume."
        : "Meta has paused delivery at the account level. Check your account status and payment method in Meta.",
    };
  }

  if (campaign.hasIssues && campaign.issuesInfo?.length > 0) {
    const issue = campaign.issuesInfo[0];
    return {
      tone: "red",
      title: "Not delivering, Meta flagged an issue",
      detail: issue.error_summary || issue.error_message || "Meta flagged a delivery issue on this campaign.",
    };
  }

  // Only alarm when the user set the campaign live but Meta isn't running it.
  // A deliberately paused campaign (configured PAUSED) needs no banner.
  const configuredActive = campaign.configuredStatus === "ACTIVE";
  const eff = campaign.effectiveStatus;
  if (configuredActive && eff && eff !== "ACTIVE" && EFFECTIVE_STATUS_ALERTS[eff]) {
    return EFFECTIVE_STATUS_ALERTS[eff];
  }

  // Active and Meta isn't blocking it, but it hasn't spent in the recent window
  // (yesterday) — the paused-budget / stalled-delivery case Meta doesn't flag in
  // status. `recentSpend` is undefined until that fetch resolves, so we never
  // alarm while loading; brand-new campaigns are excluded by age.
  if (configuredActive && eff === "ACTIVE" && recentSpend === 0 && isEstablished(campaign)) {
    return {
      tone: "amber",
      title: "Active but not spending",
      detail:
        "This campaign is set to active and Meta isn't blocking it, but it hasn't spent in the last day. Check that an ad set is on with budget, and that your audience is large enough to deliver.",
    };
  }
  return null;
}
