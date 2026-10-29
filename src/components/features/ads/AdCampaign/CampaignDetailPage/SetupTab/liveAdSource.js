import { adLocks } from "@/lib/ads/meta/liveEditability";
import { editAd } from "./liveWrite";
import { LIVE_AD_EDIT_STEPS } from "@/lib/ads/meta/liveAdEditSteps";

/**
 * A LIVE Meta ad in the draft form's shape, so the Setup tab renders the draft's
 * own CreativeEditableFields instead of a second form that drifted from it.
 *
 * ⚠️ Read from `ad.creative`, which extractCreativeDetails has already flattened
 * (object_story_spec and asset_feed_spec alike). The picture arrives as a url, a
 * video's as its thumbnail, so it is `asset_url` and never an `asset_id`.
 */
export function toFormCreative(ad, { adIndex = 0, adSetIndex = 0 } = {}) {
  const c = ad?.creative || {};
  const one = (text) => (text ? [{ text }] : []);
  return {
    ad_index: adIndex,
    ad_set_index: adSetIndex,
    media_type: "image",
    is_video: Boolean(c.videoId),
    asset_id: null,
    asset_url: c.imageUrl || c.thumbnailUrl || null,
    copy: {
      primary_texts: one(c.body),
      headlines: one(c.headline || c.title),
      descriptions: one(c.description),
    },
    cta: c.callToAction || null,
    landing_url: c.linkUrl || "",
    display_link: null,
    cards: [],
  };
}

const LABELS = { primary_text: "primary text", headline: "headline", description: "description", cta: "button", link: "destination" };
const COPY_LINES = [
  ["primary_texts", "primary_text"],
  ["headlines", "headline"],
  ["descriptions", "description"],
];

/**
 * What a form save means on Meta: which one editAd field changed, and to what.
 * The form saves the whole copy object at once, so the line that differs from the
 * live ad is the edit. Null when nothing actually changed.
 */
export function liveChange(rowKey, value, ad) {
  const current = toFormCreative(ad);
  if (rowKey === "copy") {
    for (const [list, field] of COPY_LINES) {
      const next = (value?.[list]?.[0]?.text || "").trim();
      if (next !== (current.copy[list][0]?.text || "").trim()) return { field, value: next };
    }
    return null;
  }
  if (rowKey === "cta") return value && value !== current.cta ? { field: "cta", value } : null;
  if (rowKey === "landing_url") {
    const next = String(value || "").trim();
    return next !== current.landing_url ? { field: "link", value: next } : null;
  }
  return null;
}

/**
 * The form's save source for a live ad (see adFormSource). Each change is one
 * confirmed editAd call. A cancel rejects, which puts the field back.
 *
 * ⚠️ THE CONFIRM SAYS WHAT META DOES. Meta does not edit a creative, it swaps one: the ad
 * keeps its id and its results so far, goes back into review, and the whole ad set restarts
 * learning. ⚠️ It used to promise the ad keeps its comments and reactions. Meta's help says
 * the opposite (they "may not be visible" after an edit), so the card says that instead.
 */
export function liveAdSource({ ad, confirm, onChanged, onReplace, adSetName = null, adCount = null }) {
  return {
    live: true,
    locks: adLocks(ad),
    commitOnBlur: true,
    onReplaceAsset: onReplace || null,
    persist: ({ rowKey, value }) => {
      const change = liveChange(rowKey, value, ad);
      if (!change) return Promise.resolve({});
      return new Promise((resolve, reject) => confirm({
        title: `Change this live ad's ${LABELS[change.field]} on Meta?`,
        // The lead line depends on what the ad has done, so RelearnWarning writes it.
        summary: null,
        relearns: {
          scope: "ad",
          adId: ad?.id || null,
          campaignId: ad?.campaignId || ad?.campaign_id || null,
          adSetId: ad?.adsetId || ad?.adset_id || null,
          adSetName,
          adCount,
        },
        // The four Meta calls take 10-20 seconds, so Continue shows them as they happen.
        steps: LIVE_AD_EDIT_STEPS,
        progressTitle: "Updating this ad on Meta",
        doneNote: "Meta is reviewing the new version, usually within 24 hours. Blot now judges this ad on results from today on.",
        run: async ({ onStage } = {}) => {
          await editAd(ad.id, { edit: "copy", field: change.field, value: change.value }, { onStage });
          onChanged?.();
          resolve({});
        },
        // A reject after resolve is a no-op, so the modal closing after a save is safe.
        onCancel: () => reject(Object.assign(new Error("Cancelled"), { cancelled: true })),
      }));
    },
  };
}
