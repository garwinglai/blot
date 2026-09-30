/**
 * What each ad was BETTING, recorded at the moment it is pushed to Meta.
 *
 * ## ⚠️ THIS IS THE IRREVERSIBLE PIECE. READ THIS BEFORE CHANGING IT.
 *
 * Everything else in the strategy work can be fixed later and applied retroactively. This
 * cannot. An ad that goes live without its bet recorded can never be compared against the
 * campaigns around it, however much analysis is added afterwards — the spend happened, the
 * result came back, and nothing says what was being tested. Every campaign built before
 * this exists is permanently unlearnable.
 *
 * ## Where the record died
 *
 * `bridgeCohortToRows` already computed `metadata: { angle_label, awareness }` on each
 * experiment. `persistBridge` then built its insert by hand and never included it, and
 * `creative_experiments` has no metadata column to hold it anyway. So the two facts that
 * make a campaign comparable were computed on every build and thrown away on every build.
 *
 * ⚠️ SO THIS STAMPS `generated_ads.metadata`, WHICH ALREADY EXISTS AND IS ALREADY
 * WRITTEN. No migration, which matters more than usual here: migrations in this repo do
 * not reliably reach production, and the whole point of this file is that the data cannot
 * be recovered if it is missed. A stamp that ships today beats a better one that ships
 * behind a column somebody has to remember to add.
 *
 * ## ⚠️ THE ANGLE KEY IS NOT A SLUG OF THE LABEL ANY MORE
 *
 * `deriveAngleId` snake-cases whatever prose the model typed, so
 * `meta_ads_that_run_themselves` and `still_managing_meta_ads_manually` are the same bet
 * with two permanent keys — and the model retypes its angles on every tool call, so it
 * paraphrases constantly. Grouping on that key means a product that has tested one angle
 * six times looks like six angles tested once.
 *
 * `angle_strategy` is the honest identity. It is a closed enum of fourteen buyer
 * motivations, no two angles in a set may share one, and it is exactly the dimension
 * worth comparing across campaigns: did `objection` beat `pain` for this product? The
 * label is kept alongside for humans to read, never to group on.
 */
import { cleanTags } from "@/lib/ads/creative/creativeTags";

/** The fourteen motivations are the stable key; prose is not. */
export function deriveAngleKey(angle) {
  const strategy = typeof angle?.angle_strategy === "string" ? angle.angle_strategy.trim() : "";
  if (strategy) return { key: strategy, key_source: "angle_strategy" };

  /**
   * ⚠️ MARKED AS UNSTABLE ON PURPOSE. A fallback that looks like the real thing is worse
   * than no fallback: a later reader grouping on these would silently mix a stable key
   * with a paraphrase-sensitive one and report confident nonsense. The marker lets the
   * reader exclude them, and its presence in the data is the signal that something
   * upstream stopped setting angle_strategy.
   */
  const label = typeof angle?.label === "string" ? angle.label.trim().toLowerCase() : "";
  if (!label) return { key: null, key_source: null };
  return {
    key: label.replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 60) || null,
    key_source: "label_slug_unstable",
  };
}

/**
 * The per-ad record. Merged into `generated_ads.metadata` at push.
 *
 * ⚠️ EVERY FIELD HERE HAS A LIVE WRITER TODAY. Nothing is stamped speculatively: this
 * repo's own audit found four tables and a dozen fields that were written, never read,
 * and eventually deleted, plus an awareness field that was READ everywhere and written
 * nowhere for months. A slot reserved for data that does not exist yet is how that starts.
 * When the strategy begins recording which part of the buyer thesis an angle attacks,
 * add it then, with its writer in the same commit.
 *
 * @param {Object} args
 * @param {Object|null} args.angle    the box angle (see toBoxAngle)
 * @param {Object|null} args.creative the cohort creative, for its ad_index
 * @param {Object|null} args.offer    the campaign offer, to say whether THIS ad carries it
 * @returns {Object} always an object, so the caller can spread it unconditionally
 */
export function buildAdStrategyStamp({ angle = null, creative = null, offer = null } = {}) {
  const { key, key_source } = deriveAngleKey(angle);

  /**
   * ⚠️ ad_index WAS DROPPED BY THE BRIDGE AND IT IS THE JOIN BACK TO EVERYTHING. The
   * approved scene, the chat message the owner approved it in, and the picture they
   * actually looked at are all keyed on ad_index. Without it a live ad cannot be traced
   * to the shot that was agreed for it.
   */
  const adIndex = Number.isInteger(creative?.ad_index) ? creative.ad_index : null;

  /**
   * Does THIS ad carry the deal? Campaign-wide by default; a pinned offer belongs to one
   * ad only. Recorded per ad because the analysis needs to know whether an ad's result
   * was bought with a discount, and a campaign-level offer flag cannot answer that for a
   * pinned one.
   */
  const pin = Number.isInteger(offer?.applies_to_ad_index) ? offer.applies_to_ad_index : null;
  const carriesOffer = offer ? (pin === null || pin === adIndex) : false;

  return {
    angle_key: key,
    angle_key_source: key_source,
    // For humans reading a row. NEVER group on this.
    angle_label: angle?.label || null,
    // The stage this ad's words and layout were written for. Read by nothing until this
    // exists — which is why every ad ever built ran on the no-awareness default.
    awareness: angle?.awareness || null,
    // The distinct reason this angle argued somebody buys. The semantic content behind
    // the key, kept so two campaigns' angles can be compared by a human or a judge.
    buyer_reason: angle?.buyer_reason || null,
    ad_index: adIndex,
    carries_offer: carriesOffer,
    offer_type: carriesOffer ? (offer?.type || null) : null,
    // What the ad is made of beyond its argument: who it speaks to, its picture, how the
    // hook opens, the offer it leads with (creativeTags.js). Written by the concepts step
    // in the same commit that added it. Results pool on these across campaigns, because
    // under Meta's current delivery that is what a campaign can actually teach.
    creative_tags: cleanTags(angle?.tags),
  };
}
