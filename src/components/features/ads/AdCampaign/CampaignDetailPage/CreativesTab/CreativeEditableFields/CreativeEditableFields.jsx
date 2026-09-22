"use client";

import { useState } from "react";
import MediaTypeField from "./fields/MediaTypeField";
import AssetField from "./fields/AssetField";
import CarouselCardsField from "./fields/CarouselCardsField";
import LandingUrlField from "./fields/LandingUrlField";
import TextPlacementField from "./fields/TextPlacementField";
import HeadlineField from "./fields/HeadlineField";
import PrimaryTextField from "./fields/PrimaryTextField";
import CtaField from "./fields/CtaField";
import DescriptionField from "./fields/DescriptionField";
import DisplayLinkField from "./fields/DisplayLinkField";
import AdIdentitySection from "./fields/AdIdentitySection";
import AdTrackingSection from "./fields/AdTrackingSection";
import { SettingsSection, MoreOptionsSection } from "@/components/features/ads/AdCampaign/CampaignDetailPage/SettingsKit";
import { missingForAd } from "@/lib/ads/plan/completeness";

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
 * Grouped and ordered as Ads Manager's own ad step — Identity, Ad setup, Ad
 * creative, Tracking — so the three settings pages read as one form split across
 * campaign, ad set and ad.
 *
 * ⚠️ DESTINATION COMES SECOND, DIRECTLY AFTER IDENTITY, BECAUSE IT IS THE ONLY FIELD ON THIS
 * PAGE THAT CAN WASTE THE WHOLE BUDGET. Who the ad posts as and where the click goes are the
 * two facts that decide whether a click is worth anything; everything below them is the
 * argument for taking it. It used to sit at the bottom of "Ad creative", under four copy
 * fields, which put the most expensive mistake on the page in the least-read position.
 *
 * ⚠️ ONE FIELD IS HIDDEN AND ONLY ONE: THE DISPLAY LINK. Every field Meta will PUBLISH is on
 * the page — the description used to sit behind "More options" and an owner checking an ad
 * before spending money on it had to know to go looking. The display link is different: Meta
 * already prints the destination's domain, so blank is the correct answer almost always, and
 * an empty box asking for a URL that already has a good default reads as work outstanding.
 *
 * ⚠️ IDENTITY AND TRACKING READ HERE BUT ARE EDITED A LEVEL UP. Meta stores both
 * on the ad, and an owner about to spend money on this ad should be able to see
 * which Page it posts as and what it counts without leaving it. Blot holds one
 * value per campaign and writes it to every ad, so these fields say where they
 * are set rather than offering an edit that would quietly change every other ad.
 */
export default function CreativeEditableFields({ creative, planId, planData = null, leadDestination = null, leadFormName = null, leadFormSpec = null, onLeadFormSaved = null, onSaved, onPreviewChange }) {
  const adIndex = creative?.ad_index;

  const [switching, setSwitching] = useState(false);

  if (!creative) return null;
  const shared = { planId, adIndex, creative, onSaved, onPreviewChange };
  const isCarousel = creative.media_type === "carousel";
  // What this ad still needs, from the same module the nav tree's ⚠ and the
  // launch footer read. `copy` covers both the primary text and the headline,
  // so both carry the mark until the pair is written.
  const needs = new Set(
    missingForAd(creative, planData, {
      needsLeadForm: leadDestination === "INSTANT_FORM",
      planFormSpec: leadFormSpec,
    }).map((m) => m.key),
  );
  return (
    <div className="space-y-5">
      <AdIdentitySection planId={planId} planData={planData} />

      <SettingsSection title="Destination">
        <LandingUrlField
          planId={planId}
          adIndex={adIndex}
          creative={creative}
          planData={planData}
          leadDestination={leadDestination}
          leadFormName={leadFormName}
          leadFormSpec={leadFormSpec}
          needed={needs.has("landing_url") || needs.has("lead_form")}
          onSaved={onSaved}
          onLeadFormSaved={onLeadFormSaved}
        />
        {/* An in-ad form has no URL on it, so there is nothing to display differently. */}
        {leadDestination !== "INSTANT_FORM" && (
          <MoreOptionsSection compact label="More destination options" defaultOpen={!!creative.display_link}>
            <DisplayLinkField planId={planId} adIndex={adIndex} creative={creative} onSaved={onSaved} />
          </MoreOptionsSection>
        )}
      </SettingsSection>

      <SettingsSection title="Ad setup">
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
          <AssetField {...shared} needed={needs.has("asset")} />
        )}
      </SettingsSection>

      <SettingsSection title="Ad creative">
        <PrimaryTextField {...shared} needed={needs.has("copy")} />
        {!isCarousel && <HeadlineField {...shared} needed={needs.has("copy")} />}
        {!isCarousel && <DescriptionField {...shared} />}
        <CtaField {...shared} needed={needs.has("cta")} />
        {/* Last, because it governs the copy above it rather than adding to it.
            Carousel copy lives on the cards, and Meta does not offer this there. */}
        {!isCarousel && (
          <TextPlacementField
            planId={planId}
            adIndex={adIndex}
            creative={creative}
            planPlacement={planData?.creative_settings?.text_placement || null}
            onSaved={onSaved}
          />
        )}
      </SettingsSection>

      <AdTrackingSection
        creative={creative}
        planId={planId}
        planData={planData}
        campaignName={planData?.campaign_name || null}
      />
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
