"use client";

import { useState, useEffect } from "react";
import { CheckIcon } from "@heroicons/react/24/solid";
import { ModalPortal } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { useMetaModalHold } from "@/components/features/tutorial/useMetaModalHold";
import PixelStatusBadge from "./PixelStatusBadge";
import MissingPixelHint from "./MissingPixelHint";

/**
 * ⚠️ NO SHORTCUT TO CAMPAIGNS DURING THE WELCOME TUTORIAL — the same rule
 * MetaConnectedModal holds, and this is the second door into it. The walkthrough's
 * next step teaches the owner to reach Campaigns themselves, from the rail or the
 * row in chat, so a button here skips the step it exists to teach. The modal stays:
 * confirming the pixel saved is the whole reason it appears. Done is the only way
 * out while the tutorial is running.
 *
 * ⚠️ THE RULE LIVES IN THE MODAL, NOT IN THE CALLER, so a second caller cannot
 * reintroduce the shortcut by passing the prop. SavedScreen already renders Done
 * full-width when there is nothing to go to, so withholding the callback is the
 * whole change.
 *
 * ⚠️ AND THE WALKTHROUGH WAITS FOR THIS TO CLOSE. `metaConnected` went true
 * several clicks ago, back when the ad account landed, so Blot's next response
 * used to type itself out behind this dialog. See useMetaModalHold.
 */
export default function PixelSelectorModal({ integration, onSelect, onGoToCampaigns, onClose }) {
  const { active: tutorialActive } = useTutorial();
  useMetaModalHold(Boolean(integration));
  const [pixels, setPixels] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  const metadata = integration?.userIntegration?.metadata;
  const alreadySelected = metadata?.pixel_id;

  // Reset internal state on re-open — the modal stays mounted (parent always
  // renders it, guarded via `if (!integration) return null`), so stale state
  // would show a previous session's success screen on the next open.
  useEffect(() => {
    if (!integration) return;
    setSaved(false);
    setSaving(false);
    setError(null);
    setSelectedId(alreadySelected || null);
    refreshPixels();
  }, [integration]);

  const refreshPixels = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/integrations/meta/refresh-pixels", { method: "POST" });
      const data = await res.json();
      if (data.pixels?.length) {
        setPixels(data.pixels);
        if (data.pixels.length === 1) setSelectedId(data.pixels[0].id);
        else if (alreadySelected) setSelectedId(alreadySelected);
      } else {
        setPixels([]);
      }
    } catch { setError("Couldn't load pixels"); }
    setLoading(false);
  };

  const handleSave = async () => {
    if (!selectedId) return;
    setSaving(true);
    setError(null);
    try {
      const res = await fetch("/api/integrations/meta/select-pixel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pixelId: selectedId }),
      });
      if (!res.ok) { setError((await res.json()).error || "Couldn't save"); return; }
      setSaved(true);
      window.dispatchEvent(new CustomEvent("meta-pixels-updated"));
    } catch { setError("Something went wrong. Try again."); }
    finally { setSaving(false); }
  };

  if (!integration) return null;

  return (
    <ModalPortal>
    <div className="fixed inset-0 z-[100] flex items-center justify-center">
      <div className="absolute inset-0 bg-coal/50 backdrop-blur-sm" onClick={onClose} />
      {/* Frame: header + content + actions are siblings. List scrolls inside,
          header and footer stay pinned. max-h-[85vh] leaves breathing room. */}
      <div className="relative bg-paper rounded-xl shadow-xl max-w-lg w-full mx-4 flex flex-col max-h-[85vh]">
        {/* Header only renders in the picking/loading/empty states — on the
            saved screen, "Select a pixel" + its description are stale copy. */}
        {!saved && (
          <div className="p-6 pb-0">
            <ModalHeader onClose={onClose} />
          </div>
        )}

        {saved ? (
          <div className="p-6">
            <SavedScreen
              onDone={onSelect}
              onGoToCampaigns={tutorialActive ? null : onGoToCampaigns}
              adAccountName={metadata?.ad_account_name}
              pixelName={pixels.find((p) => p.id === selectedId)?.name || metadata?.pixel_name}
            />
          </div>
        ) : loading && pixels.length === 0 ? (
          <p className="px-6 py-8 text-[12px] text-slate text-center">Loading pixels…</p>
        ) : pixels.length === 0 ? (
          <div className="p-6 pt-4">
            <NoPixelsState
              onClose={onClose}
              adAccountName={metadata?.ad_account_name}
              onRefresh={refreshPixels}
              refreshing={loading}
            />
          </div>
        ) : (
          <PixelPicker
            pixels={pixels}
            selectedId={selectedId}
            onSelect={setSelectedId}
            onSave={handleSave}
            onSkip={() => { setSelectedId(null); setSaved(true); }}
            saving={saving}
            error={error}
            adAccountName={metadata?.ad_account_name}
            onRefresh={refreshPixels}
            refreshing={loading}
          />
        )}
      </div>
    </div>
    </ModalPortal>
  );
}

function ModalHeader({ onClose }) {
  return (
    <div className="flex items-start justify-between mb-5">
      <div className="space-y-1">
        <h2 className="text-[15px] font-medium text-ink">Select a pixel</h2>
        <p className="text-[13px] text-slate leading-snug">
          Pixels track events like purchases, add to carts, and link clicks.
        </p>
      </div>
      <button onClick={onClose} className="p-1 -mr-1 -mt-1 text-slate hover:text-ink transition-colors shrink-0">
        <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
        </svg>
      </button>
    </div>
  );
}

function SavedScreen({ onDone, onGoToCampaigns, adAccountName, pixelName }) {
  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <h3 className="text-[15px] font-medium text-ink">You&apos;re all set</h3>
        <ul className="space-y-1">
          {adAccountName && (
            <li className="flex items-baseline gap-2 text-[13px] text-slate leading-snug">
              <span className="text-slate/40">•</span>
              <span>
                <span className="text-ink/70">Ad account</span> · {adAccountName}
              </span>
            </li>
          )}
          {pixelName && (
            <li className="flex items-baseline gap-2 text-[13px] text-slate leading-snug">
              <span className="text-slate/40">•</span>
              <span>
                <span className="text-ink/70">Pixel</span> · {pixelName}
              </span>
            </li>
          )}
        </ul>
      </div>
      {onGoToCampaigns ? (
        <div className="flex items-center w-full">
          {/* Strict 3/4 : 1/4 split of the modal's inner width. Using explicit
              width fractions (not flex) so button content can't expand the
              ratio — "Done" stays a 25% column even as a text link. */}
          <button
            onClick={onGoToCampaigns}
            className="w-3/4 px-3 py-2 bg-plum text-on-plum rounded-md text-[13px] font-medium hover:bg-plum/90 transition-colors"
          >
            Go to campaigns
          </button>
          <button
            onClick={onDone}
            className="w-1/4 text-[12px] text-slate hover:text-ink transition-colors"
          >
            Done
          </button>
        </div>
      ) : (
        <button
          onClick={onDone}
          className="w-full px-3 py-2 bg-plum text-on-plum rounded-md text-[13px] font-medium hover:bg-plum/90 transition-colors"
        >
          Done
        </button>
      )}
    </div>
  );
}

function NoPixelsState({ onClose, adAccountName, onRefresh, refreshing }) {
  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <p className="text-[11px] uppercase tracking-wide text-slate">No pixels found</p>
        <p className="text-[13px] text-slate leading-snug">
          No pixel is assigned to {adAccountName || "this ad account"}. Create one in Events Manager
          or assign an existing one, then refresh. Blot runs on link-click optimization until you do.
        </p>
      </div>
      <MissingPixelHint adAccountName={adAccountName} onRefresh={onRefresh} refreshing={refreshing} />
      <button onClick={onClose} className="w-full text-center text-[12px] text-slate hover:text-ink transition-colors">
        Done
      </button>
    </div>
  );
}

function PixelPicker({ pixels, selectedId, onSelect, onSave, onSkip, saving, error, adAccountName, onRefresh, refreshing }) {
  return (
    <>
      <div className="px-6 flex-1 overflow-y-auto min-h-0">
        <div className="space-y-0.5 -mx-1">
          {pixels.map((pixel) => (
            <PixelRow
              key={pixel.id}
              pixel={pixel}
              isSelected={selectedId === pixel.id}
              onSelect={() => onSelect(pixel.id)}
            />
          ))}
        </div>
        <div className="pt-3">
          <MissingPixelHint adAccountName={adAccountName} onRefresh={onRefresh} refreshing={refreshing} />
        </div>
      </div>

      <div className="p-6 pt-4 space-y-3">
        {error && (
          <div className="px-3 py-2 rounded-md text-[12px] text-apricot-deep bg-apricot/10/50 border border-apricot/30/60">
            {error}
          </div>
        )}
        <div className="flex items-center gap-3">
          <button
            onClick={onSave}
            disabled={!selectedId || saving}
            className="flex-1 px-3 py-2 bg-plum text-on-plum rounded-md text-[13px] font-medium hover:bg-plum/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            {saving ? "Saving…" : "Connect"}
          </button>
          <button onClick={onSkip} className="text-[12px] text-slate hover:text-ink transition-colors">
            Skip
          </button>
        </div>
      </div>
    </>
  );
}

function PixelRow({ pixel, isSelected, onSelect }) {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`w-full flex items-center gap-3 px-2.5 py-2 rounded-md transition-colors text-left ${
        isSelected ? "bg-coal/5" : "hover:bg-slate/5"
      }`}
    >
      <span
        className={`w-4 h-4 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
          isSelected ? "border-ink" : "border-slate/30"
        }`}
      >
        {isSelected && <span className="w-2 h-2 rounded-full bg-coal" />}
      </span>
      <div className="flex-1 min-w-0">
        <span className="text-[13px] font-medium text-ink block truncate">{pixel.name}</span>
        <span className="text-[11px] text-ink/45">{pixel.id}</span>
      </div>
      {pixel.status && <PixelStatusBadge status={pixel.status} />}
    </button>
  );
}
