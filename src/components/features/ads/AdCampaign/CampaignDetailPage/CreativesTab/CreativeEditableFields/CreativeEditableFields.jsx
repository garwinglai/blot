"use client";

import { useState } from "react";
import MediaTypeField from "./fields/MediaTypeField";
import AssetField from "./fields/AssetField";
import CarouselCardsField from "./fields/CarouselCardsField";
import AiMediaField from "./fields/AiMediaField";
import LandingUrlField from "./fields/LandingUrlField";
import TextPlacementField from "./fields/TextPlacementField";
import HeadlineField from "./fields/HeadlineField";
import PrimaryTextField from "./fields/PrimaryTextField";
import CtaField from "./fields/CtaField";
import DescriptionField from "./fields/DescriptionField";
import MoreOptionsSection from "@/components/features/ads/AdCampaign/CampaignDetailPage/PlanBriefView/v5/PlanContext/MoreOptionsSection";

/**
 * Editable form for one creative_cohort_drafts row.
 *
 * Sits to the LEFT of the placement preview in CreativePreviewArea and lets
 * the user edit every copy field directly. Chat advises; this form is the editor.
 *
 * Each field is its own component owning its useFieldSaver instance so dirty
 * tracking is per-field — a stream write to ad 3's headline won't clobber
 * the user's in-progress edit on the same ad.
 *
 * Field order mirrors Meta's ad anatomy: asset + destination first
 * (what the ad IS), then text placement + headline + body (what it SAYS and
 * where each line may appear), then CTA + description (the actionable /
 * supporting bits).
 */
export default function CreativeEditableFields({ creative, planId, planData = null, planLandingUrl, leadDestination = null, leadFormName = null, leadFormSpec = null, onLeadFormSaved = null, onSaved, onPreviewChange }) {
  const adIndex = creative?.ad_index;

  const [switching, setSwitching] = useState(false);

  if (!creative) return null;
  const shared = { planId, adIndex, creative, onSaved, onPreviewChange };
  const isCarousel = creative.media_type === "carousel";
  // Description is Meta's optional supporting line — tuck it behind "More
  // options" so the essential copy fields lead, but keep it open when the ad
  // already has one so existing text is never hidden.
  const hasDescription = Boolean(creative?.copy?.descriptions?.[0]?.text);

  return (
    <div className="space-y-4">
      <MediaTypeField {...shared} onBusyChange={setSwitching} />
      {/* Carousel replaces the single asset + per-ad headline/description with a
          cards editor (each card owns its image + headline + description). The
          shared primary text, CTA, and destination stay creative-level. While the
          format PATCH is in flight, show a skeleton so the swap has feedback. */}
      {switching ? (
        <FormatSwitchSkeleton />
      ) : isCarousel ? (
        <CarouselCardsField {...shared} />
      ) : (
        <AssetField {...shared} />
      )}
      {/* Sits with the media because that is what it is about: whether the
          pictures on this ad were made by AI. Meta keeps it in the same part of
          the ad editor. */}
      <AiMediaField creative={creative} />
      <LandingUrlField
        planId={planId}
        adIndex={adIndex}
        creative={creative}
        planLandingUrl={planLandingUrl}
        leadDestination={leadDestination}
        leadFormName={leadFormName}
        leadFormSpec={leadFormSpec}
        onLeadFormSaved={onLeadFormSaved}
        onSaved={onSaved}
      />
      {/* Sits between the destination and the copy because that is what it
          governs: where each line is allowed to appear. Carousel copy lives on
          the cards, and Meta does not offer this there. */}
      {!isCarousel && (
        <TextPlacementField
          planId={planId}
          adIndex={adIndex}
          creative={creative}
          planPlacement={planData?.creative_settings?.text_placement || null}
          onSaved={onSaved}
        />
      )}
      {!isCarousel && <HeadlineField {...shared} />}
      <PrimaryTextField {...shared} />
      <CtaField {...shared} />
      {!isCarousel && (
        <MoreOptionsSection label="Add a description" defaultOpen={hasDescription}>
          <DescriptionField {...shared} />
        </MoreOptionsSection>
      )}
    </div>
  );
}

/**
 * Placeholder shown in the asset/cards slot while the Format toggle's PATCH is
 * in flight — the switch does a server round-trip (two, when seeding a carousel
 * card), so this is the "working…" feedback between click and the field swap.
 */
function FormatSwitchSkeleton() {
  return (
    <div className="space-y-1.5" aria-busy="true">
      <div className="h-3 w-14 rounded bg-slate/15 animate-pulse" />
      <div className="w-[208px] max-w-full aspect-square rounded-lg bg-slate/15 animate-pulse" />
    </div>
  );
}
