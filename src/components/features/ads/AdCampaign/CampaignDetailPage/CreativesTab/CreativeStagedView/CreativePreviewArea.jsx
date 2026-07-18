"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { useAssets } from "@/hooks/brand";
import {
  FeedAdPreview,
  StoriesAdPreview,
  ReelsAdPreview,
} from "../PlacementPreviews";
import CreativeEditableFields from "../CreativeEditableFields";
import RegenerateAdModal from "./RegenerateAdModal";
import AdTitleBar from "./AdTitleBar";
import { CREATIVE_ASPECTS } from "@/lib/ads/creative/aspectRatio";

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

const PLACEMENT_TABS = [
  { id: "feed", label: "Feed" },
  { id: "stories", label: "Stories" },
  { id: "reels", label: "Reels" },
];

// Which image ratio each placement tab is served, in the same fallback order
// the push flow uses (placementCustomization GROUP_RATIO_PREFERENCE). The
// preview reads the ratio off the active tab — the ratio chips are a read-only
// readout of what exists, not a picker — so what you see matches what Meta gets.
const TAB_RATIO_PREFERENCE = {
  feed: ["4:5", "1:1"],
  stories: ["9:16", "4:5", "1:1"],
  reels: ["9:16", "4:5", "1:1"],
};

// First ratio in the tab's preference chain that actually has an asset. Always
// resolves (the chain ends at 1:1, which is the primary image).
function pickServedRatio(tab, variantAssetId) {
  const pref = TAB_RATIO_PREFERENCE[tab] || ["1:1"];
  for (const r of pref) {
    if (variantAssetId(r)) return r;
  }
  return "1:1";
}

// The preview scales with the panel instead of sitting at a fixed 280px, so it
// grows and shrinks as the user resizes the workspace. `cqw` tracks the
// `@container/creative` width (the panel, not the viewport), and the clamp
// floors it at 220px so it never collapses and caps it at 340px so it doesn't
// crowd out the form column. Everything inside the frame is aspect-ratio based,
// so the whole preview reflows as one group.
const PREVIEW_WIDTH = "clamp(220px, 32cqw, 340px)";

export default function CreativePreviewArea({ creative, brand, products, planId, planLandingUrl, leadDestination = null, leadFormName = null, leadFormSpec = null, onLeadFormSaved = null, onDeleteAd = null, liveOverlay = {}, onPreviewChange, readOnly = false }) {
  const [activeTab, setActiveTab] = useState("feed");
  const [regenOpen, setRegenOpen] = useState(false);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const safetyTimerRef = useRef(null);
  const { assets } = useAssets();

  // Posts the regen prompt into chat via the same `blot:auto-send` pipe
  // CampaignDetailContent uses for plan-approval auto-prompts. Blot
  // picks up the message, calls apply_field_revision (direct write, no
  // approval card), and the cohort-draft SWR poll + per-field cache
  // push refresh the form. We also fire `blot:field-regenerated` so the
  // matching field components pulse their borders when the new values
  // land — silent text swaps would otherwise be easy to miss.
  const handleRegenConfirm = useCallback((message, fieldKeys) => {
    if (typeof window === "undefined") return;
    setIsRegenerating(true);
    // Safety auto-clear: if the chat-turn-complete event somehow never
    // fires (network error, abort, stuck stream), don't leave the
    // button spinning forever. 60s is well past the per-regen timeout.
    if (safetyTimerRef.current) clearTimeout(safetyTimerRef.current);
    safetyTimerRef.current = setTimeout(() => setIsRegenerating(false), 60_000);
    window.dispatchEvent(new CustomEvent("blot:auto-send", {
      detail: { text: message },
    }));
    if (creative?.ad_index != null && Array.isArray(fieldKeys) && fieldKeys.length > 0) {
      window.dispatchEvent(new CustomEvent("blot:field-regenerated", {
        detail: { adIndex: creative.ad_index, fields: fieldKeys },
      }));
    }
  }, [creative?.ad_index]);

  // Clear the loading state when the chat turn finishes — same event
  // useCohortDraft listens for to refetch the draft. By the time the
  // turn ends, apply_field_revision has either written the new values
  // (success) or errored. Either way the button should stop spinning.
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

  // Per-ratio image set. Variants are valid only while the 1:1 still matches the
  // box's primary asset_id (a manual swap leaves the reframed set stale). The
  // preview shows the ratio the ACTIVE PLACEMENT TAB is served (see push's
  // placement customization) — not a user-chosen ratio — so it mirrors delivery.
  const variants = creative?.asset_variants;
  const variantsValid =
    variants && variants["1:1"]?.asset_id && variants["1:1"].asset_id === (creative?.asset_id || null);

  // The asset for a given ratio, or null when that size wasn't generated. 1:1
  // always resolves to the primary image (the size every ad has).
  const variantAssetId = (ratio) =>
    (variantsValid && variants[ratio]?.asset_id) || (ratio === "1:1" ? effectiveAssetId : null);

  const servedRatio = pickServedRatio(activeTab, variantAssetId);
  const previewAssetId = variantAssetId(servedRatio) || effectiveAssetId;
  const previewAsset = previewAssetId
    ? (assets || []).find((a) => a.id === previewAssetId) || null
    : null;
  const assetForPreview = previewAsset
    ? { url: previewAsset.url, mime_type: previewAsset.mime_type || "image/jpeg" }
    : null;

  const activeTabLabel = PLACEMENT_TABS.find((t) => t.id === activeTab)?.label || "this placement";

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

  // Regenerate only makes sense once there's a real ad on the page — an image
  // AND copy to redraft. On an unstarted box (or one with just an image and no
  // copy yet) the button has nothing to act on, so we hide it entirely.
  const hasCopyToRegen = Boolean(previewCopy.primary_text || previewCopy.headline);
  const showRegenerate = Boolean(effectiveAssetId) && hasCopyToRegen;

  const previewBrand = {
    name: brand?.business_name || products?.[0]?.name?.split(" ")[0] || "Your Brand",
    avatar_url: brand?.avatar_url || null,
    domain: brand?.domain || null,
  };

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* Ad title row — editable name on the left, "Regenerate ad" + delete on
          the right. Shared with the empty pane via AdTitleBar so both surfaces
          carry the same affordances. */}
      <AdTitleBar creative={creative} planId={planId} onDeleteAd={onDeleteAd} readOnly={readOnly}>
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
            planLandingUrl={planLandingUrl}
            leadDestination={leadDestination}
            leadFormName={leadFormName}
            leadFormSpec={leadFormSpec}
            onLeadFormSaved={onLeadFormSaved}
            onPreviewChange={onPreviewChange}
          />
        </fieldset>

        <div className="shrink-0 pt-4 pb-6 @min-[620px]/creative:min-h-0 @min-[620px]/creative:overflow-y-auto @min-[620px]/creative:pr-2">
            {/* Regenerate ad moved up to the ad-title row; the preview column
                now leads with the placement tabs. */}
            <div className="mb-2 flex items-center gap-1">
              {PLACEMENT_TABS.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTab(t.id)}
                  className={`text-[11px] px-2.5 py-1 rounded-md border transition-colors ${
                    activeTab === t.id
                      ? "bg-plum text-white border-plum"
                      : "bg-card text-ink border-slate/25 hover:border-slate"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            {/* Read-only size readout. The chips are NOT a picker — the ratio
                is chosen by the active placement tab (what Meta actually serves
                there). A chip is highlighted when it's the size served to the
                current tab, plain when it exists but isn't served here, and
                dashed/faint when that size wasn't generated. */}
            <div className="mb-1.5 flex items-center gap-1.5" role="list" aria-label="Generated sizes">
              {CREATIVE_ASPECTS.map((ar) => {
                const exists = Boolean(variantAssetId(ar));
                const served = ar === servedRatio;
                return (
                  <span
                    key={ar}
                    role="listitem"
                    title={
                      served
                        ? `Served to ${activeTabLabel}`
                        : exists
                          ? "Generated"
                          : "Not generated. Meta auto-crops the square here."
                    }
                    className={`text-[10px] px-2 py-0.5 rounded-full border ${
                      served
                        ? "bg-plum/10 text-plum border-plum/50 font-medium"
                        : exists
                          ? "bg-card text-slate border-slate/25"
                          : "bg-transparent text-slate/35 border-slate/20 border-dashed"
                    }`}
                  >
                    {ar}
                  </span>
                );
              })}
            </div>
            {/* The frame is FIXED per surface (feed 4:5, stories/reels 9:16);
                the served variant is letterboxed inside it (fit="contain") so a
                non-matching size shows device-real gray/black bars instead of
                resizing the preview. */}
            {activeTab === "feed" && (
              <FeedAdPreview
                asset={assetForPreview}
                brand={previewBrand}
                copy={previewCopy}
                cta={previewCta}
                aspectRatio="4/5"
                fit="contain"
                width={PREVIEW_WIDTH}
              />
            )}
            {activeTab === "stories" && (
              <StoriesAdPreview
                asset={assetForPreview}
                brand={previewBrand}
                copy={previewCopy}
                cta={previewCta}
                fit="contain"
                width={PREVIEW_WIDTH}
              />
            )}
            {activeTab === "reels" && (
              <ReelsAdPreview
                asset={assetForPreview}
                brand={previewBrand}
                copy={previewCopy}
                cta={previewCta}
                fit="contain"
                width={PREVIEW_WIDTH}
              />
            )}
          </div>
        </div>

      <RegenerateAdModal
        isOpen={regenOpen}
        onClose={() => setRegenOpen(false)}
        adIndex={creative?.ad_index ?? 0}
        onConfirm={handleRegenConfirm}
      />
    </div>
  );
}

function firstVariantText(arr) {
  if (!Array.isArray(arr)) return null;
  const found = arr.find((v) => v?.text && v.text.trim().length > 0);
  return found?.text || null;
}

/**
 * Inline button on the ad-title row (right-aligned) to redraft the ad.
 * Dark "ink" pill wrapped in a 2px animated brand-gradient ring — same
 * color cycle as the WorkspaceShell splitter. No blur: the ring stays
 * tight to the button so it reads as one compact unit next to the ad
 * title. Hover inverts to a paper pill with ink text.
 */
function RegenerateAllButton({ onClick, disabled = false, loading = false }) {
  return (
    <motion.div
      animate={{
        backgroundPositionX: ["100%", "0%"],
        backgroundPositionY: ["0%", "100%"],
      }}
      transition={{
        // Speed up the gradient cycle while regenerating — gives the
        // button a perceptible "I'm working" energy without changing
        // layout. Returns to the calm 3.5s drift when idle.
        duration: loading ? 1.4 : 3.5,
        repeat: Infinity,
        ease: "linear",
      }}
      style={{
        background:
          "linear-gradient(225deg, var(--color-plum) 0%, var(--color-apricot) 25%, var(--color-grape) 50%, var(--color-apricot) 75%, var(--color-plum) 100%)",
        backgroundSize: "300% 300%",
        padding: "2px",
      }}
      className="inline-block rounded-full"
    >
      <button
        type="button"
        onClick={onClick}
        disabled={disabled || loading}
        aria-busy={loading}
        className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-coal text-cream hover:bg-paper hover:text-ink text-[11px] font-medium transition-colors disabled:opacity-70 disabled:cursor-wait"
      >
        <ArrowPathIcon className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
        {loading ? "Regenerating…" : "Regenerate ad"}
      </button>
    </motion.div>
  );
}
