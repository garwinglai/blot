"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowPathIcon, ChevronLeftIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import { useAssets } from "@/hooks/brand";
import { useResolveAssetIds } from "@/hooks/brand/useResolveAssetIds";
import {
  FeedAdPreview,
  StoriesAdPreview,
  ReelsAdPreview,
  CarouselAdPreview,
} from "../PlacementPreviews";
import CreativeEditableFields from "../CreativeEditableFields";
import RegenerateAdModal from "./RegenerateAdModal";
import AdTitleBar from "./AdTitleBar";
import { AD_PREVIEW_WIDTH } from "../../adPaneMetrics";
import { advertiserFor } from "../PlacementPreviews/advertiserFor";

/**
 * Right pane of the staged view: editable form fields (left) sit side-by-side
 * with the placement preview (right). Chat is the advisor; this form is the
 * editor. The pointer-labels checklist was removed — the editable form below
 * each field shows the same fill state via its own input value, making the
 * separate checklist redundant.
 *
 * The editable form uses per-field debounced PATCH and dirty tracking so
 * runBatch's stream doesn't overwrite in-progress keystrokes.
 *
 * `liveOverlay` and `onPreviewChange` are owned by CreativeStagedView so
 * the sibling nav can also read live in-progress edits when deriving
 * each ad's status indicator. We just thread them through here.
 */

// The preview scales with the panel instead of sitting at a fixed 280px, so it
// grows and shrinks as the user resizes the workspace. The rule lives in
// adPaneMetrics, which the workspace also sizes the campaign panel from, so the
// preview's full size and the width the panel opens at agree. `cqw` in it tracks
// the `@container/creative` width (the pane, not the viewport). Everything inside
// the frame is aspect-ratio based, so the whole preview reflows as one group.
const PREVIEW_WIDTH = AD_PREVIEW_WIDTH;

// Placement previews the user can flip between. Beta: every placement shows the
// same 1:1 image (Meta adapts it per placement at delivery — see push). Kept as
// preview-only navigation, not a per-placement editor.
const PLACEMENT_TABS = [
  { id: "feed", label: "Feed" },
  { id: "stories", label: "Stories" },
  { id: "reels", label: "Reels" },
];

/**
 * Which platform the preview is mocking.
 *
 * ⚠️ THE PLACEMENT TABS CANNOT ANSWER THIS. Feed, Stories and Reels each exist
 * on BOTH Facebook and Instagram, so the format alone never says which account
 * the ad appears as — and the two differ: Facebook shows the Page's name, and
 * Instagram shows the linked account's handle. Every preview drew the Page on
 * every surface, which made the owner's Instagram choice invisible on the one
 * screen built to show them their ad.
 *
 * The carousel already needed this, for a different reason: the two feeds
 * render its cards differently (per-card CTA cards vs one CTA bar + caption).
 * One control now, shared, so the choice holds when the format tab changes.
 */
const SURFACE_TABS = [
  { id: "facebook", label: "Facebook" },
  { id: "instagram", label: "Instagram" },
];

export default function CreativePreviewArea({ creative, brand, products, planId, planData = null, planLandingUrl, leadDestination = null, leadFormName = null, leadFormSpec = null, onLeadFormSaved = null, liveOverlay = {}, onPreviewChange, readOnly = false, onExitManual = null }) {
  const [activeTab, setActiveTab] = useState("feed");
  const [surface, setSurface] = useState("facebook");
  const [regenOpen, setRegenOpen] = useState(false);
  // The regeneration runs inside a chat turn, so this clears on
  // blot:chat-turn-complete (see below), not on a fetch we own.
  const [isRegenerating, setIsRegenerating] = useState(false);
  const safetyTimerRef = useRef(null);
  // rawAssets, not assets: the transformed list renames mime_type -> mimeType
  // and is subject to the hook's own tab/search filters. A by-id lookup wants
  // the raw rows.
  // rawAssets only. `isLoading` is deliberately NOT read here any more — see the
  // comment on mediaLoading below for why it was the wrong question.
  const { rawAssets } = useAssets();

  // The request goes into chat via the same `blot:auto-send` pipe
  // CampaignDetailContent uses for plan-approval auto-prompts. Blot picks it up,
  // calls propose_ad_regeneration, and answers with an approval card carrying
  // the new copy and picture. Nothing on this ad changes until the user approves
  // there — so there is deliberately no write, and no success state, here.
  //
  // We don't fire `blot:field-regenerated` at this point either: that event now
  // means "an approved change is landing", and the fields it names go into their
  // updating state. Blot is only drafting a proposal yet.
  // ⚠️ THE AD TRAVELS WITH THE ACTION. This dispatched { text } only, so the ad
  // the owner was looking at was dropped right here — and the whole chain to carry
  // it already existed (detail.adIndex → scopeAdIndex → pageContext.active_ad_index
  // → ctx.activeAdIndex). With it missing, the tool fell back to a stale
  // last_active_ad_index and edited a different ad. Dogfooded 2026-08-13: clicking
  // Regenerate on ad 2 rebuilt ad 1.
  const handleRegenConfirm = useCallback((message) => {
    if (typeof window === "undefined" || !message) return;
    setIsRegenerating(true);
    // Safety auto-clear: if the chat-turn-complete event somehow never fires
    // (network error, abort, stuck stream), don't leave the button spinning
    // forever. Image generation runs 60-120s inside the turn, so this sits past
    // the route's own 300s ceiling rather than under it.
    if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    safetyTimerRef.current = setTimeout(() => setIsRegenerating(false), 310_000);
    window.dispatchEvent(new CustomEvent("blot:auto-send", {
      detail: { text: message, adIndex: creative?.ad_index ?? null },
    }));
  }, [creative?.ad_index]);

  // Clear the loading state when the chat turn finishes — the same event
  // useCohortDraft listens for to refetch the draft. By then Blot has either
  // posted the approval card or said why it couldn't, so the button is done
  // spinning either way. What happens next is the user's call, on the card.
  useEffect(() => {
    if (typeof window === "undefined") return;
    function onTurnComplete() {
      if (safetyTimerRef.current) {
        clearTimeout(safetyTimerRef.current);
        safetyTimerRef.current = null;
      }
      setIsRegenerating(false);
    }
    window.addEventListener("blot:chat-turn-complete", onTurnComplete);
    return () => {
      window.removeEventListener("blot:chat-turn-complete", onTurnComplete);
      if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    };
  }, []);

  const effectiveAssetId = "asset_id" in liveOverlay
    ? liveOverlay.asset_id
    : (creative?.asset_id || null);

  // Beta: every placement previews the same 1:1 primary image. Meta adapts it
  // per placement at delivery (see the push note below). Per-placement crops are
  // deferred, so there's no variant resolution here — just the primary asset.
  const previewAsset = effectiveAssetId
    ? (rawAssets || []).find((a) => a.id === effectiveAssetId) || null
    : null;
  const assetForPreview = previewAsset
    ? { url: previewAsset.url, mime_type: previewAsset.mime_type || "" }
    : null;

  /**
   * ⚠️ THIS USED TO READ `assetsLoading && Boolean(effectiveAssetId) && !assetForPreview`
   * AND THE FIRST TERM MADE THE WHOLE THING DEAD. SWR raises `isLoading` only when there
   * is no cached data at all, and the workspace shell fetches the library on page load,
   * so from the second render of a session onward it is false — the skeleton below was
   * unreachable and every ad whose asset row had not been refetched rendered as an ad
   * with NO asset. Live 2026-09-10: two freshly generated ads, both with real images,
   * previewed as "No 1/1 asset" until the 60s dedupe lapsed.
   *
   * useResolveAssetIds ignores the fetch's opinion and asks whether the row exists,
   * refreshes the library once when it does not, and can give up so a deleted asset
   * does not spin. See its header.
   */
  const { resolving: mediaLoading, missing: mediaMissing } = useResolveAssetIds(
    [effectiveAssetId],
    rawAssets,
  );

  const previewCopy = {
    primary_text: "primary_text" in liveOverlay
      ? liveOverlay.primary_text
      : firstVariantText(creative?.copy?.primary_texts),
    headline: "headline" in liveOverlay
      ? liveOverlay.headline
      : firstVariantText(creative?.copy?.headlines),
    description: "description" in liveOverlay
      ? liveOverlay.description
      : firstVariantText(creative?.copy?.descriptions),
  };
  const previewCta = "cta" in liveOverlay ? liveOverlay.cta : (creative?.cta || null);

  // Carousel: resolve each card's asset_id → { url, mime_type } for the preview
  // track. media_type + cards read from the live overlay first so a format flip
  // or card edit reflects instantly.
  const effectiveMediaType = "media_type" in liveOverlay ? liveOverlay.media_type : (creative?.media_type || "image");
  const isCarousel = effectiveMediaType === "carousel";
  const effectiveCards = "cards" in liveOverlay ? liveOverlay.cards : (creative?.cards || []);
  const previewCards = (effectiveCards || []).map((card) => {
    const a = card?.asset_id ? (rawAssets || []).find((x) => x.id === card.asset_id) : null;
    return { ...card, asset: a ? { url: a.url, mime_type: a.mime_type || "" } : null };
  });
  // Same defect, same fix: a card pointing at an id we have no row for is unresolved,
  // not a card without a picture.
  const { resolving: cardsLoading } = useResolveAssetIds(
    previewCards.map((c) => c?.asset_id),
    rawAssets,
  );

  // Regenerate only makes sense once there's a real ad on the page — media AND
  // copy to redraft. On an unstarted box (or one with just an image and no copy
  // yet) the button has nothing to act on, so we hide it entirely. A carousel's
  // media lives in `cards`, not `asset_id`, so it counts too.
  const hasCopyToRegen = Boolean(previewCopy.primary_text || previewCopy.headline);
  const hasMedia = Boolean(effectiveAssetId) || previewCards.length > 0;
  const showRegenerate = hasMedia && hasCopyToRegen;

  // What the regenerate modal calls the picture, and what the server will redraw
  // it as. Video is asset-determined, not a stored media_type — a drop-in clip
  // leaves the column at "image" — so the bound asset's mime decides, the same
  // rule MediaTypeField and the push bridge use.
  const regenMediaType = isCarousel
    ? "carousel"
    : (previewAsset?.mime_type || "").startsWith("video/") ? "video" : "image";

  // Who the ad appears as on the surface being previewed — the Page on Facebook,
  // the linked account's handle on Instagram, and the Page on Instagram too when
  // the owner chose that. One resolver, so every preview just draws what it is
  // handed. See advertiserFor.
  const previewBrand = advertiserFor({
    surface,
    page: {
      name: brand?.business_name || products?.[0]?.name?.split(" ")[0] || "Your Brand",
      avatar_url: brand?.avatar_url || null,
    },
    instagram: brand?.instagram || null,
    instagramMode: brand?.instagram_mode || "account",
  });

  // Where this ad actually sends people, resolved exactly the way LandingUrlField
  // and the Meta push do: the ad's own override first, then the plan's product
  // url. Nullish coalescing, NOT `||`, so a deliberately cleared override stays
  // cleared instead of snapping back to the plan url.
  //
  // ⚠️ The previews used to draw the BRAND's domain here, falling back to the
  // literal "yourbrand.com". A NomoHaus ad whose Destination read nomohaus.com
  // previewed as YOURBRAND.COM, so the one surface that exists to show you where
  // an ad goes could not catch a wrong or missing link. It reads the destination
  // now, and an empty one renders as something to fix.
  const effectiveDestination = "landing_url" in liveOverlay
    ? liveOverlay.landing_url
    : (creative?.landing_url ?? planLandingUrl ?? "");

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Way back out of a blank form the user opened with "Build it myself".
          Only rendered while the ad is still empty, so nothing is lost by
          taking it. Sits above the title as the first thing read on the pane. */}
      {onExitManual && (
        <div className="shrink-0 px-4 pt-3 -mb-1">
          <button
            type="button"
            onClick={() => onExitManual(creative)}
            className="inline-flex items-center gap-1 -ml-1 pl-1 pr-2 py-0.5 rounded-md text-[12px] text-slate hover:text-ink hover:bg-slate/5 transition-colors"
          >
            <ChevronLeftIcon className="w-3.5 h-3.5" />
            Ask Blot to generate
          </button>
        </div>
      )}
      {/* Ad title row: the name on the left, "Regenerate ad" on the right. Shared
          with the empty pane via AdTitleBar so both surfaces title the ad alike. */}
      <AdTitleBar creative={creative} planId={planId} planData={planData} readOnly={readOnly}>
        {showRegenerate && !readOnly && (
          <RegenerateAllButton
            onClick={() => setRegenOpen(true)}
            loading={isRegenerating}
          />
        )}
      </AdTitleBar>
      {/* Editable fields (left) + preview (right). Wide layout (side-by-side):
          each column is its own scroll region, so a long form and a tall
          preview move independently — scrolling the copy never nudges the
          preview and vice versa. Narrow layout (stacked): the row collapses to
          a column and the whole area scrolls as one, since separate scrollbars
          make no sense when they're on top of each other. Container queries
          (not viewport) drive the switch because the panel is resizable. */}
      <div className="flex-1 min-h-0 flex flex-col @min-[620px]/creative:flex-row gap-4 px-4 overflow-y-auto @min-[620px]/creative:overflow-hidden">
        {/* Read-only after push: a disabled fieldset natively locks every
            input, textarea, and button inside (copy, asset swap, CTA, lead
            form), so the launched ads render as a view-only record. */}
        <fieldset
          disabled={readOnly}
          className="min-w-0 border-0 p-0 m-0 pt-4 pb-6 @min-[620px]/creative:flex-1 @min-[620px]/creative:min-h-0 @min-[620px]/creative:overflow-y-auto @min-[620px]/creative:pr-3"
        >
          <CreativeEditableFields
            creative={creative}
            planId={planId}
            planData={planData}
            planLandingUrl={planLandingUrl}
            leadDestination={leadDestination}
            leadFormName={leadFormName}
            leadFormSpec={leadFormSpec}
            onLeadFormSaved={onLeadFormSaved}
            onPreviewChange={onPreviewChange}
          />
        </fieldset>

        <div className="shrink-0 pt-4 pb-6 @min-[620px]/creative:min-h-0 @min-[620px]/creative:overflow-y-auto @min-[620px]/creative:pr-2">
            {/* Which platform, on every format. It decides the account the ad
                appears as, and for a carousel the card chrome too. */}
            <div className="mb-3 flex flex-wrap items-center gap-1">
              {SURFACE_TABS.map((t) => (
                <PreviewPill key={t.id} active={surface === t.id} onClick={() => setSurface(t.id)}>
                  {t.label}
                </PreviewPill>
              ))}
            </div>
            {isCarousel ? (
              /* Carousel runs in the feed only, and the two feeds render it
                 differently: per-card CTA cards vs one CTA bar + caption. */
              <>
                <CarouselAdPreview
                  brand={previewBrand}
                    destinationUrl={effectiveDestination}
                  primaryText={previewCopy.primary_text || ""}
                  cta={previewCta}
                  cards={previewCards}
                  width={PREVIEW_WIDTH}
                  surface={surface}
                  loading={cardsLoading}
                />
              </>
            ) : (
              <>
                {/* Placement pills — flip the preview between surfaces. Beta: every
                    surface shows the same 1:1 image, letterboxed into that placement's
                    frame (fit="contain"). Meta adapts the single image per placement
                    at delivery; per-placement crops are deferred. */}
                <div className="mb-3 flex flex-wrap items-center gap-1">
                  {PLACEMENT_TABS.map((t) => (
                    <PreviewPill key={t.id} active={activeTab === t.id} onClick={() => setActiveTab(t.id)}>
                      {t.label}
                    </PreviewPill>
                  ))}
                </div>
                {activeTab === "feed" && (
                  <FeedAdPreview
                    asset={assetForPreview}
                    brand={previewBrand}
                    destinationUrl={effectiveDestination}
                    copy={previewCopy}
                    cta={previewCta}
                    aspectRatio="auto"
                    width={PREVIEW_WIDTH}
                    loading={mediaLoading}
                    missing={mediaMissing}
                  />
                )}
                {activeTab === "stories" && (
                  <StoriesAdPreview
                    asset={assetForPreview}
                    brand={previewBrand}
                    destinationUrl={effectiveDestination}
                    copy={previewCopy}
                    cta={previewCta}
                    fit="contain"
                    width={PREVIEW_WIDTH}
                    loading={mediaLoading}
                    missing={mediaMissing}
                  />
                )}
                {activeTab === "reels" && (
                  <ReelsAdPreview
                    asset={assetForPreview}
                    brand={previewBrand}
                    destinationUrl={effectiveDestination}
                    copy={previewCopy}
                    cta={previewCta}
                    fit="contain"
                    width={PREVIEW_WIDTH}
                    loading={mediaLoading}
                    missing={mediaMissing}
                  />
                )}
              </>
            )}
          </div>
        </div>

      <RegenerateAdModal
        isOpen={regenOpen}
        onClose={() => setRegenOpen(false)}
        adIndex={creative?.ad_index ?? 0}
        mediaType={regenMediaType}
        onConfirm={handleRegenConfirm}
      />
    </div>
  );
}

/** One pill, for the format row and the platform row alike. */
function PreviewPill({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`text-[11px] px-2.5 py-1 rounded-md border transition-colors ${
        active
          ? "bg-plum text-on-plum border-plum"
          : "bg-card text-ink border-slate/25 hover:border-slate"
      }`}
    >
      {children}
    </button>
  );
}

function firstVariantText(arr) {
  if (!Array.isArray(arr)) return null;
  const found = arr.find((v) => v?.text && v.text.trim().length > 0);
  return found?.text || null;
}

/**
 * Redraft the ad, on the ad-title row. The shared ink button: square corners like the
 * page's other controls, and it spins its own icon while the redraft runs.
 */
function RegenerateAllButton({ onClick, disabled = false, loading = false }) {
  return (
    <Button variant="secondary" size="sm" icon={ArrowPathIcon} onClick={onClick} disabled={disabled} loading={loading} aria-busy={loading}>
      {loading ? "Regenerating…" : "Regenerate ad"}
    </Button>
  );
}
