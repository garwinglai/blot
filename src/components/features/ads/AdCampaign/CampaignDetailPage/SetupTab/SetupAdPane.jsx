"use client";

import { useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import { FeedAdPreview, StoriesAdPreview, ReelsAdPreview } from "../CreativesTab/PlacementPreviews";
import SetupCard from "./SetupCard";
import SetupAdFields from "./SetupAdFields";
import { AD_PREVIEW_WIDTH } from "../adPaneMetrics";

// Same three the draft's CreativePreviewArea offers. Meta adapts one asset across
// placements at delivery, so these are views of one ad, not per-placement editors.
const PLACEMENT_TABS = [
  { id: "feed", label: "Feed" },
  { id: "stories", label: "Stories" },
  { id: "reels", label: "Reels" },
];

// Matches the draft pane, from the same rule: the preview scales with the panel rather than
// sitting at a fixed width, floored so it never collapses and capped so it cannot crowd out
// the settings. Here `cqw` measures the card, which is what holds the two columns.
const PREVIEW_WIDTH = AD_PREVIEW_WIDTH;

/**
 * Map a LIVE Meta ad onto the preview components' props.
 *
 * ⚠️ Read from `ad.creative`, where transformAd puts the copy. `ad.body` and `ad.headline` are
 * undefined and render an empty card. extractCreativeDetails has already flattened
 * object_story_spec and asset_feed_spec, so link, video and Advantage+ ads share one shape.
 */
export function toPreviewProps(ad, brand) {
  const c = ad?.creative || {};
  const url = c.imageUrl || c.thumbnailUrl || null;
  return {
    // Always an image, even for a video ad: Meta hands back a video ID, not a playable
    // file, so the thumbnail stands in.
    asset: url ? { url, mime_type: "image/jpeg" } : null,
    // Same two fields, resolved the same way, as the draft pane's previewBrand — so an ad
    // looks identical before and after it went live.
    brand: { name: brand?.name || "Your Brand", avatar_url: brand?.avatar_url || null },
    copy: { primary_text: c.body || "", headline: c.title || "", description: c.description || "" },
    destinationUrl: c.linkUrl || null,
    cta: c.callToAction || "LEARN_MORE",
  };
}

/**
 * One live ad: the placement preview beside its settings, the way the draft's ad pane
 * arranges them.
 *
 * The fields are read-only. Meta does not edit a live creative in place, it takes a new one,
 * and there is no executor for that here. Blot builds the replacement in chat instead.
 */
export default function SetupAdPane({ ad, adSetName, onReplace, statusControl = null }) {
  const [tab, setTab] = useState("feed");
  const { brandKit } = useBrandKit();
  const props = toPreviewProps(ad, {
    // Brand kits carry the name as `business_name` or nested `business.name`. Take either
    // rather than showing "Your Brand" over a real advertiser's ad.
    name: brandKit?.business_name || brandKit?.brand_name || brandKit?.business?.name || null,
    avatar_url: brandKit?.logo_url || null,
  });

  const Preview = tab === "stories" ? StoriesAdPreview : tab === "reels" ? ReelsAdPreview : FeedAdPreview;

  return (
    <div className="@container/setupad">
      <SetupCard kind={adSetName ? `Ad · ${adSetName}` : "Ad"} title={ad?.name || "Ad"} right={statusControl}>
        <div className="flex flex-col gap-5 py-3 @min-[720px]/setupad:flex-row @min-[720px]/setupad:items-start">
          <div className="min-w-0 flex-1">
            <SetupAdFields ad={ad} onReplace={onReplace} />
          </div>

          <div className="shrink-0" style={{ width: PREVIEW_WIDTH }}>
            <div className="mb-2 inline-flex rounded-lg bg-slate/8 p-0.5">
              {PLACEMENT_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={`rounded-md px-2.5 py-1 text-[12px] transition-colors ${
                    tab === t.id ? "bg-paper text-ink shadow-sm font-medium" : "text-slate hover:text-ink"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <Preview {...props} width="100%" aspectRatio={tab === "feed" ? "auto" : "9/16"} />
          </div>
        </div>
      </SetupCard>
    </div>
  );
}
