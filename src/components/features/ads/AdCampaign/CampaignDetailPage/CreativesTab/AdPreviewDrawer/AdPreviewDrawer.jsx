"use client";

import { useEffect, useState } from "react";
import { SettingsDrawer } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { FeedAdPreview, StoriesAdPreview, ReelsAdPreview, CarouselAdPreview } from "../PlacementPreviews";
import { advertiserFor } from "../PlacementPreviews/advertiserFor";
import { AD_PREVIEW_MAX_PX } from "../../adPaneMetrics";
import Segmented from "./Segmented";
import ZoomControl from "./ZoomControl";

/**
 * ⚠️ FEED IS DRAWN AS FACEBOOK, STORIES AND REELS AS INSTAGRAM, AND THE NAMES
 * LINE ABOVE COVERS THE REST. The two platforms differ only in the account the
 * ad appears as (the Page's name vs the linked handle) and a carousel's card
 * chrome. A platform switch doubled the controls to show that one fact, so the
 * fact is printed once instead and each placement is drawn where most of its
 * spend runs.
 */
const PLACEMENTS = [
  { id: "feed", label: "Feed", surface: "facebook", Preview: FeedAdPreview, extra: { aspectRatio: "auto" } },
  { id: "stories", label: "Stories", surface: "instagram", Preview: StoriesAdPreview, extra: { fit: "contain" } },
  { id: "reels", label: "Reels", surface: "instagram", Preview: ReelsAdPreview, extra: { fit: "contain" } },
];

/**
 * The frame's width, solved from the HEIGHT it has, so the whole ad fits the
 * drawer without scrolling. `cqh` is the stage's height (it is a size container).
 * Stories and Reels are 9:16. A feed ad is its picture (up to 4:5) plus ~200px of
 * name, copy, link row and reactions, so its width is what is left, over 1.25.
 */
const FIT = {
  tall: `min(${AD_PREVIEW_MAX_PX}px, 100cqw, 100cqh * 9 / 16)`,
  feed: `min(${AD_PREVIEW_MAX_PX}px, 100cqw, (100cqh - 200px) / 1.25)`,
};

/** Each zoom step scales the fitted frame, so 100% is always the whole ad. */
const zoomed = (fit, zoom) => (zoom === 1 ? fit : `calc(${fit} * ${zoom})`);

/**
 * The ad as people will see it, in a drawer beside the form.
 *
 * `placement` opens it on that view ("feed" | "stories" | "reels"), so a click on the 9:16
 * picture lands on Stories. Each opening starts back at 100%, the whole ad. Zooming in grows
 * the frame past the stage, which scrolls, so the picture can be read up close.
 */
export default function AdPreviewDrawer({ isOpen, onClose, preview, brand, products, placement = null }) {
  const [placementId, setPlacementId] = useState("feed");
  const [zoom, setZoom] = useState(1);
  useEffect(() => {
    if (!isOpen) return;
    setZoom(1);
    if (placement) setPlacementId(placement);
  }, [isOpen, placement]);
  if (!preview) return null;

  const page = {
    name: brand?.business_name || products?.[0]?.name?.split(" ")[0] || "Your Brand",
    avatar_url: brand?.avatar_url || null,
  };
  const on = (surface) => advertiserFor({
    surface, page, instagram: brand?.instagram || null, instagramMode: brand?.instagram_mode || "account",
  });
  const view = preview.isCarousel ? PLACEMENTS[0] : PLACEMENTS.find((p) => p.id === placementId);
  const { Preview } = view;

  return (
    <SettingsDrawer isOpen={isOpen} onClose={onClose} title="Preview">
      <div className="flex h-full flex-col gap-3">
        <dl className="flex flex-wrap gap-x-4 gap-y-1 text-[12px]">
          <Account platform="Facebook" name={on("facebook").name} />
          <Account platform="Instagram" name={on("instagram").name} />
        </dl>
        <div className="flex items-center gap-2">
          {!preview.isCarousel && (
            <div className="min-w-0 flex-1">
              <Segmented label="Placement" options={PLACEMENTS} value={placementId} onChange={(id) => { setPlacementId(id); setZoom(1); }} />
            </div>
          )}
          <div className="ml-auto"><ZoomControl zoom={zoom} onChange={setZoom} /></div>
        </div>
        {/* ⚠️ mx-auto, NOT justify-center. A zoomed frame is wider than the stage, and a
            centred flex child overflows to BOTH sides, where the left half can't be scrolled
            to. The w-max wrapper grows with the frame, so all of it scrolls. */}
        <div className="blot-scroll min-h-0 flex-1 overflow-auto overscroll-contain" style={{ containerType: "size" }}>
          <div className="flex min-w-full w-max">
            <div className="mx-auto">
              {preview.isCarousel ? (
                <CarouselAdPreview
                  brand={on("facebook")}
                  destinationUrl={preview.destination}
                  primaryText={preview.copy.primary_text || ""}
                  cta={preview.cta}
                  cards={preview.cards}
                  width={zoomed(FIT.feed, zoom)}
                  surface="facebook"
                  loading={preview.cardsLoading}
                />
              ) : (
                <Preview
                  {...view.extra}
                  asset={preview.media}
                  brand={on(view.surface)}
                  destinationUrl={preview.destination}
                  copy={preview.copy}
                  cta={preview.cta}
                  width={zoomed(view.id === "feed" ? FIT.feed : FIT.tall, zoom)}
                  loading={preview.mediaLoading}
                  missing={preview.mediaMissing}
                />
              )}
            </div>
          </div>
        </div>
      </div>
    </SettingsDrawer>
  );
}

function Account({ platform, name }) {
  return (
    <div className="flex items-baseline gap-1.5 min-w-0">
      <dt className="text-slate">{platform}</dt>
      <dd className="truncate font-medium text-ink">{name}</dd>
    </div>
  );
}
