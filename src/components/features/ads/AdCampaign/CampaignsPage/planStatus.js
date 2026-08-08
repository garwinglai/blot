// One definition of "this plan made it to Meta", shared by the Plans panel tabs
// and the row action in DraftsTable. Everything before the push is a draft the
// user can still edit; everything at or after it is infrastructure that exists
// in the ad account, whether it's delivering, paused, or archived.
export const PUSHED_STATUSES = new Set([
  "in_meta_drafts",
  "pushed",
  "live",
  "idle",
  "paused",
  "archived",
  "deleted",
]);

// meta_campaign_id is the harder signal — a plan with one exists in the ad
// account no matter what its status string says. Status is the fallback for
// rows where the id didn't come back on the list payload.
export function isPushedToMeta(campaign) {
  if (!campaign) return false;
  if (campaign.meta_campaign_id) return true;
  return PUSHED_STATUSES.has((campaign.status || "").toLowerCase());
}
