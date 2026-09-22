/**
 * Every settings change Blot can make on a campaign that already exists.
 *
 * One folder because the three are one form split across three Meta objects, and what is
 * absent from each file is as load-bearing as what is in it (see lib/ads/meta/liveEditability,
 * the table the settings form reads to decide which fields it may even offer).
 */
export { executeEditCampaign } from "./editCampaign";
export { executeEditAdSet } from "./editAdSet";
export { executeEditAd } from "./editAd";
