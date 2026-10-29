"use client";

import { useState } from "react";
import { useBrandKit } from "@/hooks/brand";
import AdPreviewDrawer from "../CreativesTab/AdPreviewDrawer";
import CreativeEditableFields from "../CreativesTab/CreativeEditableFields";
import { AdFormSourceProvider } from "../CreativesTab/CreativeEditableFields/adFormSource";
import { PaneHeader } from "../SettingsKit";
import { useSetupConfirm } from "./SetupConfirm";
import { editAd } from "./liveWrite";
import { liveAdSource, toFormCreative } from "./liveAdSource";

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
 * One live ad, in the draft's own ad form: same header, same sections, same order,
 * same preview drawer. What differs is where a change goes (Meta, after a confirm)
 * and which fields Meta will take — both handed to the form by liveAdSource.
 *
 * `ordinal` is the ad's position down the tree, so it reads "Ad 3" as the draft
 * does. `planData` is the tab's live plan shape, which the Identity and Tracking
 * rows read.
 */
export default function SetupAdPane({ ad, ordinal = 1, adSetIndex = 0, planData = null, planId = null, adSetName, adSetAdCount = null, onReplace, onChanged }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  // The placement a clicked picture runs in, so the 9:16 opens on Stories. Null keeps the last one.
  const [previewPlacement, setPreviewPlacement] = useState(null);
  const openPreview = (placement = null) => { setPreviewPlacement(placement); setPreviewOpen(true); };
  const { brandKit } = useBrandKit();
  const { confirm, modal } = useSetupConfirm();
  const props = toPreviewProps(ad, {
    // Brand kits carry the name as `business_name` or nested `business.name`. Take either
    // rather than showing "Your Brand" over a real advertiser's ad.
    name: brandKit?.business_name || brandKit?.brand_name || brandKit?.business?.name || null,
    avatar_url: brandKit?.logo_url || null,
  });
  // The drawer's shape. A live ad arrives resolved, so nothing is loading.
  const preview = {
    media: props.asset,
    copy: props.copy,
    cta: props.cta,
    destination: props.destinationUrl,
    isCarousel: false,
    cards: [],
    mediaLoading: false,
    mediaMissing: false,
  };
  const creative = toFormCreative(ad, { adIndex: ordinal - 1, adSetIndex });
  // The Page the ad posts as lives on its creative, not on the ad set.
  const formPlanData = { ...planData, identity: { page_id: ad?.creative?.objectStorySpec?.page_id || null } };

  return (
    <div className="min-w-0">
      <PaneHeader
        title={`Ad ${ordinal}`}
        name={{
          value: ad?.name || "",
          title: "Click to rename this ad on Meta",
          onSave: async (name) => { await editAd(ad.id, { edit: "name", name }); onChanged?.(); },
        }}
        context={adSetName ? `in ${adSetName}` : null}
      />
      <AdFormSourceProvider value={liveAdSource({ ad, confirm, onChanged, onReplace, adSetName, adCount: adSetAdCount })}>
        <CreativeEditableFields
          creative={creative}
          // Only read: it names the ad account whose pixels Tracking lists. The live
          // source never writes to the plan.
          planId={planId}
          planData={formPlanData}
          onOpenPreview={openPreview}
        />
      </AdFormSourceProvider>
      <AdPreviewDrawer
        isOpen={previewOpen}
        placement={previewPlacement}
        onClose={() => setPreviewOpen(false)}
        preview={preview}
        brand={{ business_name: props.brand.name, avatar_url: props.brand.avatar_url }}
      />
      {modal}
    </div>
  );
}
