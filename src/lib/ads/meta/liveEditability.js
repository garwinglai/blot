/**
 * What Meta lets you change on a campaign that already exists, and what it does not.
 *
 * ⚠️ THIS IS THE ONE TABLE. The Setup tab renders the SAME settings form the draft does
 * (CampaignDetailsSection, CampaignBudgetSection, ConversionSection, BudgetScheduleSection,
 * AudienceSection, DeliverySection), so without a per-field answer every field would read as
 * editable and half of them would fail at the API. A second copy of these rules living in a
 * component is how the form and the executor end up disagreeing.
 *
 * A locked field returns the SENTENCE the owner reads, not a boolean, because "you cannot
 * change this" without "and here is what to do instead" is the kind of dead end that sends
 * someone to Ads Manager to find out.
 *
 * Every rule here is Meta's, and the ones that cost us a live failure say so:
 *   - the conversion event is immutable on a published ad set (error 3260011, verified live
 *     — see lib/ads/actions/registry.js)
 *   - placements ARE editable in place, and the change restarts learning (verified live)
 *
 * Pure — no IO, no React.
 */

/** Keyed by the field key the settings sections pass to `locks`. */
export const CAMPAIGN_FIELDS = {
  AD_ACCOUNT: "ad_account",
  BUYING_TYPE: "buying_type",
  OBJECTIVE: "objective",
  SPECIAL_AD_CATEGORIES: "special_ad_categories",
  BUDGET_LEVEL: "budget_level",
  BUDGET_SCHEDULES: "budget_schedules",
  BUDGET_CADENCE: "budget_cadence",
  BUDGET_AMOUNT: "budget_amount",
  AD_SET_BUDGETS: "ad_set_budgets",
  SCHEDULE: "schedule",
  BID_STRATEGY: "bid_strategy",
  BUDGET_SHARING: "budget_sharing",
  SPEND_CAP: "spend_cap",
  NAME: "name",
};

export const AD_SET_FIELDS = {
  NAME: "name",
  CONVERSION_LOCATION: "conversion_location",
  PIXEL: "pixel",
  CONVERSION_EVENT: "conversion_event",
  PERFORMANCE_GOAL: "performance_goal",
  BUDGET: "budget",
  BUDGET_SCHEDULES: "budget_schedules",
  SCHEDULE: "schedule",
  SPEND_LIMITS: "spend_limits",
  BID_STRATEGY: "bid_strategy",
  DAYPARTING: "dayparting",
  ADVANTAGE_AUDIENCE: "advantage_audience",
  LOCATIONS: "locations",
  AGE: "age",
  LANGUAGES: "languages",
  INTERESTS: "interests",
  CUSTOM_AUDIENCES: "custom_audiences",
  PLACEMENTS: "placements",
  ATTRIBUTION: "attribution",
};

export const AD_FIELDS = {
  NAME: "name",
  FORMAT: "format",
  IDENTITY: "identity",
  ASSET: "asset",
  DESTINATION: "destination",
  HEADLINE: "headline",
  PRIMARY_TEXT: "primary_text",
  DESCRIPTION: "description",
  BUTTON: "button",
  DISPLAY_LINK: "display_link",
  TRACKING: "tracking",
};

/**
 * Every edit that puts the ad set back into Meta's learning phase. The field still saves,
 * the owner is told what it costs first. Per feedback_no_hard_blocks: state it, never block it.
 */
export const RELEARNS = new Set([
  AD_SET_FIELDS.ADVANTAGE_AUDIENCE, AD_SET_FIELDS.LOCATIONS, AD_SET_FIELDS.AGE,
  AD_SET_FIELDS.LANGUAGES, AD_SET_FIELDS.INTERESTS, AD_SET_FIELDS.CUSTOM_AUDIENCES,
  AD_SET_FIELDS.PLACEMENTS, AD_SET_FIELDS.BID_STRATEGY,
]);

/** The line under a field whose edit restarts learning, in the owner's words. */
export const RELEARN_NOTE =
  "Changing this restarts the ad set's learning phase, so delivery is rougher for a few days while Meta re-optimises.";

/**
 * Has this entity ever delivered? Meta refuses a start date in the past on something that
 * already started, so the answer decides whether the start half of the schedule is offered.
 */
function hasStarted(entity) {
  const start = entity?.startTime ? new Date(entity.startTime).getTime() : null;
  return Number.isFinite(start) ? start <= Date.now() : false;
}

/**
 * The campaign-level locks, given the LIVE campaign.
 *
 * @param {object} campaign transformed Meta campaign (services/meta/campaigns/transform)
 * @returns {Record<string, string>} field key → the sentence saying why it cannot change
 */
export function campaignLocks(campaign) {
  const campaignHoldsBudget = !!(campaign?.dailyBudget || campaign?.lifetimeBudget);
  const isLifetime = !!campaign?.lifetimeBudget;
  const locks = {
    [CAMPAIGN_FIELDS.AD_ACCOUNT]:
      "A campaign is created on an ad account and stays there. Moving it would strand its pixel, its audiences and its billing currency.",
    [CAMPAIGN_FIELDS.BUYING_TYPE]:
      "Auction or Reservation is chosen when the campaign is created and every ad set in it has to match, so Meta will not switch a live one. Blot only buys at auction.",
    [CAMPAIGN_FIELDS.OBJECTIVE]:
      "Meta fixes the objective when the campaign is created. Running a different one means a new campaign, which Blot can build from this one.",
    [CAMPAIGN_FIELDS.SPECIAL_AD_CATEGORIES]:
      "The declaration is locked once the campaign exists, because it decides what targeting was allowed to be set. Changing it means a new campaign.",
    [CAMPAIGN_FIELDS.BUDGET_LEVEL]: campaignHoldsBudget
      ? "This campaign holds the budget. Meta cannot move it down to the ad sets after the campaign is created."
      : "Each ad set holds its own budget. Meta cannot move them up to the campaign after the campaign is created.",
    [CAMPAIGN_FIELDS.BUDGET_CADENCE]: isLifetime
      ? "A lifetime budget cannot become a daily one on a live campaign. The amount is still yours to change."
      : "A daily budget cannot become a lifetime one on a live campaign. The amount is still yours to change.",
  };

  // Advantage+ Shopping and some special-category campaigns are budget-managed by Meta,
  // which accepts the write and silently no-ops it (see updateCampaign's read-back).
  if (campaign?.isSkadnetworkAttribution) {
    locks[CAMPAIGN_FIELDS.BUDGET_AMOUNT] =
      "This campaign runs on SKAdNetwork attribution, and Meta manages its budget. Change it in Ads Manager.";
  }
  // Meta may only ever turn ad set budget sharing OFF, never back on.
  if (!campaignHoldsBudget) {
    locks[CAMPAIGN_FIELDS.BUDGET_SHARING] =
      "Meta can only ever turn budget sharing off, and only at creation. It stays as the campaign launched.";
  }
  /**
   * ⚠️ THE CAMPAIGN'S SCHEDULE IS ALWAYS LOCKED, WHETHER OR NOT IT HAS STARTED. Meta's
   * campaign start_time is read-only and merged from the ad sets, so a campaign-level write
   * was never landing — it just used to look like it had. The dates are edited on each ad
   * set, which is the object Meta takes them on.
   */
  locks[CAMPAIGN_FIELDS.SCHEDULE] = hasStarted(campaign)
    ? "This campaign has already started, so its start date is fixed. Its end date is still yours to change on each ad set."
    : "Meta keeps a campaign's dates on its ad sets and works the campaign's own out from them. Set the schedule on each ad set.";
  return locks;
}

/**
 * The ad-set locks, given the LIVE ad set and where the money sits.
 *
 * @param {object} adSet transformed Meta ad set (services/meta/adsets/transform)
 * @param {{ campaignHoldsBudget: boolean }} ctx
 */
export function adSetLocks(adSet, { campaignHoldsBudget = false } = {}) {
  const isLifetime = !!adSet?.lifetimeBudget;
  const locks = {
    [AD_SET_FIELDS.CONVERSION_LOCATION]:
      "Where the conversion happens is fixed when the ad set is created. Sending people somewhere else means a new ad set.",
    [AD_SET_FIELDS.CONVERSION_EVENT]:
      "Meta will not change the conversion event on a live ad set, because everything it has learned is about this one action. Optimising for a different event means a new ad set, which Blot can build.",
    [AD_SET_FIELDS.PIXEL]:
      "The pixel is part of the conversion Meta is optimising for, so it is fixed once the ad set exists. A different pixel means a new ad set.",
    [AD_SET_FIELDS.ATTRIBUTION]:
      "How results are attributed is set when the ad set is created and Meta keeps it, so every result it has reported is counted the same way. That covers both the window and whether it runs on incremental attribution.",
    [AD_SET_FIELDS.PERFORMANCE_GOAL]:
      "Meta fixes what the ad set optimises toward when it is created — everything it has learned is about producing that one outcome. Chasing a different one means a new ad set, which Blot can build from this one.",
  };

  if (campaignHoldsBudget) {
    locks[AD_SET_FIELDS.BUDGET] =
      "The campaign holds one budget and Meta gives more of it to whichever ad set is working. The spending limits below are how you fence this one.";
    locks[AD_SET_FIELDS.BID_STRATEGY] =
      "The campaign holds the budget, so it holds the bid strategy too. Change it on the campaign.";
  } else {
    locks[AD_SET_FIELDS.SPEND_LIMITS] =
      "Meta only accepts spending limits when the campaign holds the budget. This ad set holds its own, so its amount is the limit.";
  }

  if (!isLifetime) {
    locks[AD_SET_FIELDS.DAYPARTING] =
      "Picking specific hours needs a lifetime budget, and this ad set runs on a daily one.";
  }
  return locks;
}

/**
 * The ad-level locks.
 *
 * ⚠️ THE COPY IS EDITABLE AND THE PICTURE IS NOT, WHICH IS NOT ARBITRARY. Ads Manager edits
 * an ad's text, link and button in place, and Meta does the same through a replacement
 * creative on the same ad. Swapping the MEDIA is something Meta also allows, but a new
 * picture is a thing Blot MAKES rather than a field it stores, so it goes through chat where
 * the art direction happens.
 *
 * @param {object} ad transformed Meta ad (services/meta/ads/transform)
 */
export function adLocks(ad) {
  const locks = {
    [AD_FIELDS.FORMAT]:
      "A single image ad cannot become a video or a carousel. Running a different format means a new ad.",
    [AD_FIELDS.IDENTITY]:
      "The Facebook Page and Instagram account an ad posts as are fixed when it is created.",
    [AD_FIELDS.ASSET]:
      "Meta lets you swap the picture, but a new one is something Blot makes with you rather than a field to fill in. Ask in chat and the replacement lands back here.",
    // ⚠️ SHOWN SO THE LIVE AD PAGE MATCHES THE DRAFT'S, LOCKED BECAUSE NOTHING WRITES THEM.
    // editAd changes copy, the button and the destination only.
    [AD_FIELDS.DISPLAY_LINK]:
      "Blot does not change the display link on a live ad yet. Meta prints the destination's domain when it is blank.",
    [AD_FIELDS.TRACKING]:
      "The pixel belongs to the ad set, and Blot does not move a live ad set to a different one yet.",
  };
  // Advantage+ / flexible creatives keep their copy in asset_feed_spec as lists of variants
  // Meta mixes at delivery. Editing one of those through a single text box would silently
  // drop the other variants, so the whole creative is read-only and chat rebuilds it.
  if (ad?.creative?.assetFeedSpec) {
    const why =
      "This ad runs Meta's flexible creative, which holds several versions of every line and mixes them at delivery. Editing one line here would throw the others away, so Blot rebuilds it in chat.";
    for (const key of [AD_FIELDS.DESTINATION, AD_FIELDS.HEADLINE, AD_FIELDS.PRIMARY_TEXT, AD_FIELDS.DESCRIPTION, AD_FIELDS.BUTTON]) {
      locks[key] = why;
    }
  }
  return locks;
}

/**
 * The one helper every settings section calls: is this field editable, and if not, what is
 * the sentence. `locks` absent (the draft) means everything the section already allowed.
 */
export function fieldLock(locks, key) {
  return (locks && locks[key]) || null;
}
