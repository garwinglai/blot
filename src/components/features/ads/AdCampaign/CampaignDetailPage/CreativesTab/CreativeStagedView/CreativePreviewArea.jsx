"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { mutate as globalMutate } from "swr";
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
import { CREATIVE_ASPECTS } from "@/lib/ads/creative/aspectRatio";
import { buildAdName } from "@/lib/ads/plan/naming";
import { InlineNameEditor } from "@/components/ui/InlineNameEditor";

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

// The preview scales with the panel instead of sitting at a fixed 280px, so it
// grows and shrinks as the user resizes the workspace. `cqw` tracks the
// `@container/creative` width (the panel, not the viewport), and the clamp
// floors it at 220px so it never collapses and caps it at 340px so it doesn't
// crowd out the form column. Everything inside the frame is aspect-ratio based,
// so the whole preview reflows as one group.
const PREVIEW_WIDTH = "clamp(220px, 32cqw, 340px)";

export default function CreativePreviewArea({ creative, brand, products, planId, planLandingUrl, leadDestination = null, leadFormName = null, leadFormSpec = null, onLeadFormSaved = null, liveOverlay = {}, onPreviewChange, readOnly = false }) {
  const [activeTab, setActiveTab] = useState("feed");
  const [activeAspect, setActiveAspect] = useState("1:1");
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

  // Rename the ad — writes name_override via the same cohort-draft rows endpoint
  // the fields use, then pushes the fresh draft into the SWR cache (same key
  // useFieldSaver settles) so the nav + title update immediately.
  const handleRenameAd = useCallback(async (next) => {
    if (!planId || creative?.ad_index == null) return;
    try {
      const res = await fetch(`/api/cohort-drafts/${planId}/rows/${creative.ad_index}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ row_key: "name_override", value: next }),
      });
      if (!res.ok) return;
      const { draft } = await res.json();
      if (typeof planId === "string") {
        globalMutate(["cohort-draft", planId], { draft }, { revalidate: false });
      }
    } catch (err) {
      console.error("[rename-ad]", err?.message);
    }
  }, [planId, creative?.ad_index]);

  const effectiveAssetId = "asset_id" in liveOverlay
    ? liveOverlay.asset_id
    : (creative?.asset_id || null);

  // Per-aspect image set. Variants are valid only while the 1:1 still matches
  // the box's primary asset_id (a manual swap leaves them stale). Each aspect
  // chip previews its own generated image; when a variant is missing we fall
  // back to the primary so the surface still renders.
  const variants = creative?.asset_variants;
  const variantsValid =
    variants && variants["1:1"]?.asset_id && variants["1:1"].asset_id === (creative?.asset_id || null);

  const aspectAvailable = (aspect) =>
    variantsValid ? Boolean(variants[aspect]?.asset_id) : Boolean(effectiveAssetId);

  const aspectAssetId =
    (variantsValid && variants[activeAspect]?.asset_id) || effectiveAssetId;
  const aspectAsset = aspectAssetId
    ? (assets || []).find((a) => a.id === aspectAssetId) || null
    : null;
  const assetForPreview = aspectAsset
    ? { url: aspectAsset.url, mime_type: aspectAsset.mime_type || "image/jpeg" }
    : null;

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
      {/* Ad title — the ad's name (angle-derived by default, editable). Sits
          above the editor as the page heading for the focused ad. */}
      <div className="shrink-0 px-4 pt-3 pb-1 min-w-0">
        <InlineNameEditor
          value={buildAdName(creative)}
          onCommit={handleRenameAd}
          canEdit={!readOnly}
          ariaLabel="Rename ad"
          textClassName="text-[13px] font-semibold text-ink"
          inputClassName="text-[13px] font-semibold text-ink w-full max-w-xs"
        />
      </div>
      {/* Editable fields (left) + preview (right, sticky). The whole pane
          is the scroll container so the wheel works anywhere in the area,
          not just over the form column. The preview is `sticky top-4` so
          it visually stays in place as the form scrolls — same UX as before
          but without the "dead zone" outside the form's overflow box. */}
      <div className="flex-1 min-h-0 pl-4 pr-4 pt-4 pb-6 overflow-y-auto">
        <div className="flex flex-col @min-[620px]/creative:flex-row @min-[620px]/creative:items-start gap-4">
          {/* Read-only after push: a disabled fieldset natively locks every
              input, textarea, and button inside (copy, asset swap, CTA, lead
              form), so the launched ads render as a view-only record. */}
          <fieldset disabled={readOnly} className="flex-1 min-w-0 border-0 p-0 m-0">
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

          <div className="shrink-0 self-stretch @min-[620px]/creative:sticky @min-[620px]/creative:top-0 @min-[620px]/creative:self-start">
            {/* Regenerate ad sits at the top of the preview column,
                right-aligned. `sticky top-0` (not top-4) so the column
                pins flush with the scroll container's content top —
                top-4 stacked on top of the parent's pt-4 created a
                16px ghost gap above the button. The -mt-1.5 (-6px)
                then lifts the button TEXT baseline to match the
                "Asset" label text (the button's 2px gradient ring +
                py-1 padding push its text ~6px below its own box top
                while the Asset label has no top inset). */}
            {showRegenerate && !readOnly && (
              <>
                <div className="flex justify-end -mt-1.5">
                  <RegenerateAllButton
                    onClick={() => setRegenOpen(true)}
                    loading={isRegenerating}
                  />
                </div>
                <div className="border-t border-slate/15 mt-3 mb-3" />
              </>
            )}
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
            {/* Aspect selector — preview each generated size in the chosen
                surface. The preview frame stays fixed; the image is letterboxed
                like a real device. A missing variant (legacy single-asset boxes)
                greys out. plum is a fixed brand color, card/slate swap together,
                so every state holds in light + dark. */}
            <div className="mb-3 flex items-center gap-1">
              {CREATIVE_ASPECTS.map((ar) => {
                const available = aspectAvailable(ar);
                const active = activeAspect === ar;
                return (
                  <button
                    key={ar}
                    type="button"
                    disabled={!available}
                    onClick={() => setActiveAspect(ar)}
                    className={`text-[10px] px-2 py-0.5 rounded-full border transition-colors ${
                      active
                        ? "bg-plum/10 text-plum border-plum/50"
                        : available
                          ? "bg-card text-slate border-slate/25 hover:border-slate"
                          : "bg-card text-slate/30 border-slate/15 cursor-not-allowed"
                    }`}
                    title={available ? `Preview ${ar}` : `${ar} not generated yet`}
                  >
                    {ar}
                  </button>
                );
              })}
            </div>
            {/* The frame is FIXED per surface (feed 4:5, stories/reels 9:16);
                the selected variant is letterboxed inside it (fit="contain") so
                a non-matching aspect shows device-real gray/black bars instead
                of resizing the preview. */}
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
 * Inline button used at the top of the preview pane to redraft the ad.
 * Dark "ink" pill wrapped in a 2px animated brand-gradient ring — same
 * color cycle as the WorkspaceShell splitter. No blur: the ring stays
 * tight to the button so the unit's visible top edge aligns cleanly with
 * the "Asset" label in the form column next to it. Hover inverts to a
 * paper pill with ink text.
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
