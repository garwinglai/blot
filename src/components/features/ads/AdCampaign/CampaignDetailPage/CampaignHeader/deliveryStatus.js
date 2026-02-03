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
