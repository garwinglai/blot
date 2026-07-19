/**
 * Canonical placement groups — ONE source of truth shared by the creative
 * preview (client) and the Meta push (server).
 *
 * Mirrors Meta Ads Manager's "customize media per placement" model: users don't
 * pick raw aspect ratios, they pick a placement GROUP and Meta serves the ratio
 * that group was made for. The three groups here match Meta's buckets:
 *
 *   - feed          → Facebook + Instagram feeds        (4:5, falls back to 1:1)
 *   - stories_reels → full-screen vertical surfaces     (9:16, falls back to 4:5, 1:1)
 *   - other         → everything else (marketplace, search, right column,
 *                     Audience Network, Messenger)        (1:1, falls back to 4:5)
 *
 * `surfaces` is the Meta `customization_spec` (publisher_platforms + positions)
 * for that group; their union spans the full Advantage+ automatic-placement
 * surface, so per-placement rules keep complete coverage (see
 * placementCustomization.js COVERAGE CONTRACT).
 *
 * `editable` marks the groups the preview editor surfaces. `other` is always
 * served the square and is never actionable, so it's hidden from the editor but
 * still shipped at push.
 *
 * Pure + dependency-free so client, server, and tests share it.
 */

export const PLACEMENT_GROUPS = [
  {
    id: "feed",
    label: "Feed",
    sublabel: "Facebook and Instagram feeds",
    ratioPreference: ["4:5", "1:1"],
    // Which preview chrome renders this group (see PlacementPreviews).
    previewSurface: "feed",
    editable: true,
    surfaces: {
      publisher_platforms: ["facebook", "instagram"],
      facebook_positions: ["feed"],
      instagram_positions: ["stream", "profile_feed", "explore"],
    },
  },
  {
    id: "stories_reels",
    label: "Stories & Reels",
    sublabel: "Full-screen vertical",
    ratioPreference: ["9:16", "4:5", "1:1"],
    previewSurface: "stories",
    editable: true,
    surfaces: {
      publisher_platforms: ["facebook", "instagram"],
      facebook_positions: ["story", "facebook_reels"],
      instagram_positions: ["story", "reels"],
    },
  },
  {
    id: "other",
    label: "Other placements",
    sublabel: "Marketplace, Search, Right column, Audience Network, Messenger",
    ratioPreference: ["1:1", "4:5"],
    previewSurface: "feed",
    editable: false,
    surfaces: {
      publisher_platforms: ["facebook", "instagram", "audience_network", "messenger"],
      facebook_positions: ["marketplace", "video_feeds", "right_hand_column", "search", "instream_video"],
      instagram_positions: ["ig_search"],
      audience_network_positions: ["classic", "rewarded_video"],
      messenger_positions: ["messenger_home", "story"],
    },
  },
];

// The groups the preview editor shows (feed + stories_reels). `other` is
// push-only — always 1:1, never actionable.
export const EDITABLE_PLACEMENT_GROUPS = PLACEMENT_GROUPS.filter((g) => g.editable);

export const getPlacementGroup = (id) => PLACEMENT_GROUPS.find((g) => g.id === id) || null;

/**
 * First ratio in a group's preference chain that satisfies `hasRatio(ratio)`.
 * Always resolves — the chains all end at "1:1", the size every ad has.
 * @param {{ratioPreference: string[]}} group
 * @param {(ratio: string) => boolean} hasRatio
 */
export function servedRatioForGroup(group, hasRatio) {
  for (const ratio of group.ratioPreference) {
    if (hasRatio(ratio)) return ratio;
  }
  return "1:1";
}
