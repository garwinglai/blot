"use client";

import { useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import { FeedAdPreview, StoriesAdPreview, ReelsAdPreview } from "../CreativesTab/PlacementPreviews";
import PlanContextRow from "../PlanBriefView/v5/PlanContext/PlanContextRow";
import SetupCard from "./SetupCard";
import { adRows } from "./setupRows";

// Same three the draft's CreativePreviewArea offers. Meta adapts one asset across
// placements at delivery, so these are views of one ad, not per-placement editors.
const PLACEMENT_TABS = [
  { id: "feed", label: "Feed" },
  { id: "stories", label: "Stories" },
  { id: "reels", label: "Reels" },
];

// Matches the draft pane: the preview scales with the panel rather than sitting at a fixed
// width, floored so it never collapses and capped so it cannot crowd out the settings.
const PREVIEW_WIDTH = "clamp(220px, 32cqw, 340px)";

/**
 * Map a LIVE Meta ad onto the preview components' props.
 *
 * ⚠️ THE PREVIEWS ARE FED FROM `ad.creative`, WHERE transformAd PUTS EVERYTHING. The ad
 * node itself carries none of the copy — reading `ad.body` or `ad.headline` returns
 * undefined and renders an empty card that looks like a broken ad rather than a mapping
 * mistake. extractCreativeDetails has already flattened object_story_spec and
 * asset_feed_spec into these fields, so link ads, video ads and Advantage+ creative all
 * arrive in one shape.
 */
function toPreviewProps(ad, brand) {
  const c = ad?.creative || {};
  const url = c.imageUrl || c.thumbnailUrl || null;
  return {
    // Always an image, even for a video ad: Meta hands back a video ID, not a playable
    // file, so the thumbnail stands in. That is honest rather than a fallback — the
    // thumbnail IS the first frame a scroller sees.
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
 * ⚠️ THE FIELDS ARE READ-ONLY HERE AND THE DRAFT'S ARE NOT, WHICH IS THE HONEST
 * DIFFERENCE. The draft writes copy into plan_data and nothing exists until push; changing
 * a live ad's copy means updating a creative on Meta, and Meta does not edit creatives in
 * place — it takes a new one, which is a different operation with its own consequences
 * (the ad re-enters review, its learning resets). Until that executor exists, showing an
 * editable field would promise a save that cannot happen. Blot can already build the
 * replacement in chat, which is what "Add more" points at.
 */
export default function SetupAdPane({ ad, adSetName }) {
  const [tab, setTab] = useState("feed");
  const { brandKit } = useBrandKit();
  const props = toPreviewProps(ad, {
    // `business_name` is the shape CreativesTab reads for the very same previews; the
    // nested `business.name` is the newer one. Take either rather than showing "Your Brand"
    // over a real advertiser's ad because two shapes disagree.
    name: brandKit?.business_name || brandKit?.brand_name || brandKit?.business?.name || null,
    avatar_url: brandKit?.logo_url || null,
  });

  const Preview = tab === "stories" ? StoriesAdPreview : tab === "reels" ? ReelsAdPreview : FeedAdPreview;

  return (
    <div className="@container/setupad">
      <SetupCard kind="Ad" title={ad?.name || "Ad"}>
        <div className="flex flex-col gap-5 py-3 @min-[720px]/setupad:flex-row @min-[720px]/setupad:items-start">
          <div className="min-w-0 flex-1 -mx-4">
            <div className="[&>*]:px-4">
              {adRows(ad).map((r) => (
                <PlanContextRow key={r.label} label={r.label} info={r.info}>
                  <span className="text-ink break-words">{r.value}</span>
                </PlanContextRow>
              ))}
              {adSetName && (
                <PlanContextRow label="In ad set">
                  <span className="text-ink">{adSetName}</span>
                </PlanContextRow>
              )}
            </div>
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
