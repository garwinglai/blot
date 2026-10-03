"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowPathIcon, ChevronLeftIcon } from "@heroicons/react/24/outline";
import { Button } from "@/components/ui/Button";
import CreativeEditableFields from "../CreativeEditableFields";
import RegenerateAdModal from "./RegenerateAdModal";
import AdTitleBar from "./AdTitleBar";
import AdPreviewDrawer, { useAdPreview } from "../AdPreviewDrawer";

/**
 * Right pane of the staged view: the ad's editable form, full width. Chat is the
 * advisor; this form is the editor. The placement preview opens in a drawer from
 * the "Preview" button beside the asset, instead of a column that took half the
 * pane whether or not the owner was looking at it.
 *
 * The editable form uses per-field debounced PATCH and dirty tracking so
 * runBatch's stream doesn't overwrite in-progress keystrokes.
 *
 * `liveOverlay` and `onPreviewChange` are owned by CreativeStagedView so
 * the sibling nav can also read live in-progress edits when deriving
 * each ad's status indicator. We just thread them through here.
 */
export default function CreativePreviewArea({ creative, brand, products, planId, planData = null, planLandingUrl, leadDestination = null, leadFormName = null, leadFormSpec = null, onLeadFormSaved = null, liveOverlay = {}, onPreviewChange, readOnly = false, onExitManual = null }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  // The placement a clicked picture runs in, so the 9:16 opens on Stories. Null keeps the last one.
  const [previewPlacement, setPreviewPlacement] = useState(null);
  const openPreview = (placement = null) => { setPreviewPlacement(placement); setPreviewOpen(true); };
  const [regenOpen, setRegenOpen] = useState(false);
  // The regeneration runs inside a chat turn, so this clears on
  // blot:chat-turn-complete (see below), not on a fetch we own.
  const [isRegenerating, setIsRegenerating] = useState(false);
  const safetyTimerRef = useRef(null);
  const preview = useAdPreview({ creative, liveOverlay, planLandingUrl });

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

  // Regenerate only makes sense once there's a real ad on the page — media AND
  // copy to redraft. A carousel's media lives in `cards`, not `asset_id`.
  const hasCopyToRegen = Boolean(preview.copy.primary_text || preview.copy.headline);
  const hasMedia = Boolean(preview.assetId) || preview.cards.length > 0;
  const showRegenerate = hasMedia && hasCopyToRegen;

  // What the regenerate modal calls the picture. Video is asset-determined, not
  // a stored media_type — a drop-in clip leaves the column at "image" — so the
  // bound asset's mime decides, the same rule MediaTypeField and the push use.
  const regenMediaType = preview.isCarousel
    ? "carousel"
    : (preview.asset?.mime_type || "").startsWith("video/") ? "video" : "image";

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
        {/* The disabled fieldset also locks the Preview button beside the
            asset, so a launched ad opens its preview from here instead. */}
        {readOnly && (
          <Button variant="secondary" size="sm" onClick={() => setPreviewOpen(true)}>Preview</Button>
        )}
        {showRegenerate && !readOnly && (
          <RegenerateAllButton
            onClick={() => setRegenOpen(true)}
            loading={isRegenerating}
          />
        )}
      </AdTitleBar>
      <div className="blot-scroll flex-1 min-h-0 overflow-y-auto px-4">
        {/* Read-only after push: a disabled fieldset natively locks every
            input, textarea, and button inside (copy, asset swap, CTA, lead
            form), so the launched ads render as a view-only record. */}
        <fieldset disabled={readOnly} className="min-w-0 border-0 p-0 m-0 pt-4 pb-6">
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
            onOpenPreview={openPreview}
          />
        </fieldset>
      </div>

      <AdPreviewDrawer
        isOpen={previewOpen}
        placement={previewPlacement}
        onClose={() => setPreviewOpen(false)}
        preview={preview}
        brand={brand}
        products={products}
      />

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
