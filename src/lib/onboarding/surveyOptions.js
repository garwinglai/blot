/*
 * The three questions asked during onboarding, between the website step and
 * the brand review — they cover the wait while the site is scraped, so the
 * answers are captured before the review rather than after it. Answers land in
 * user_profiles.onboarding_state.survey (JSONB — no schema change).
 *
 * Query acquisition mix with:
 *   select onboarding_state->'survey'->>'acquisitionSource' as source, count(*)
 *   from user_profiles where onboarding_state->'survey' is not null group by 1;
 */

export const ACQUISITION_SOURCES = [
  { value: "x", label: "X" },
  { value: "tiktok_organic", label: "TikTok" },
  { value: "instagram_ad", label: "Advertising: Instagram" },
  { value: "instagram_organic", label: "Organic: Instagram" },
  { value: "facebook_ad", label: "Advertising: Facebook" },
  { value: "linkedin", label: "LinkedIn" },
  { value: "referral", label: "Someone told me about it" },
  { value: "other", label: "Somewhere else" },
];

/*
 * Who Blot is displacing. Agency and freelancer stay separate buckets — an
 * agency retainer is roughly $3k/mo and a freelancer is a fraction of that, so
 * they're different competitive stories, not one "outsourced" answer.
 */
export const ADS_MANAGED_BY = [
  { value: "me", label: "I do" },
  { value: "team", label: "Someone on my team" },
  { value: "agency", label: "An agency" },
  { value: "freelancer", label: "A freelancer" },
  { value: "nobody", label: "Nobody yet" },
];

// Buckets, not a free-form number. A range is enough to tell a $500/mo hobbyist
// from a $20k/mo advertiser, and it is one tap instead of typing.
export const MONTHLY_AD_BUDGETS = [
  { value: "under_1k", label: "Under $1,000" },
  { value: "1k_3k", label: "$1,000 to $3,000" },
  { value: "3k_10k", label: "$3,000 to $10,000" },
  { value: "10k_30k", label: "$10,000 to $30,000" },
  { value: "over_30k", label: "More than $30,000" },
  { value: "unsure", label: "Not sure yet" },
];

/** Midpoint in dollars, for pre-filling a starting budget later. null = unknown. */
export const BUDGET_MIDPOINTS = {
  under_1k: 600,
  "1k_3k": 2000,
  "3k_10k": 6000,
  "10k_30k": 20000,
  over_30k: 40000,
  unsure: null,
};
