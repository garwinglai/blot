"use client";

import { useState, useEffect } from "react";
import { ModalPortal } from "@/components/ui";
import { useTutorial } from "@/contexts/TutorialContext";
import { useMetaModalHold } from "@/components/features/tutorial/useMetaModalHold";
import PixelStatusBadge from "./PixelStatusBadge";
import MissingPixelHint from "./MissingPixelHint";

/**
 * The default pixel, the second dialog after connecting Meta.
 *
 * ⚠️ ONLY THE DEFAULT ACCOUNT'S PIXELS. refresh-pixels and select-pixel resolve the
 * same account (the plan's, when `planId` is given, else the default), so the list
 * can no longer mix one business's pixels into another's. The account name and the
 * pixel already saved come back from that call, not from a row picked client-side.
 *
 * ⚠️ No shortcut to Campaigns during the welcome tutorial. Done is the only way out
 * while the tutorial runs. The rule lives here, not in the caller, so no caller can
 * reintroduce the shortcut by passing the prop. SavedScreen renders Done full-width
 * when onGoToCampaigns is null.
 *
 * The walkthrough waits for this to close, since `metaConnected` is already
 * true once the ad account is saved. See useMetaModalHold.
 */
export default function PixelSelectorModal({ isOpen, planId = null, onSelect, onGoToCampaigns, onClose }) {
  const { active: tutorialActive } = useTutorial();
  useMetaModalHold(Boolean(isOpen));
  const [pixels, setPixels] = useState([]);
  const [account, setAccount] = useState({ adAccountId: null, adAccountName: null, currentPixelId: null });
  const [selectedId, setSelectedId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState(null);

  // Reset internal state on re-open — the modal stays mounted, so stale state
  // would show a previous session's success screen on the next open.
  useEffect(() => {
    if (!isOpen) return;
    setSaved(false);
    setSaving(false);
    setError(null);
    setSelectedId(null);
    refreshPixels();
  }, [isOpen]);

  const refreshPixels = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/integrations/meta/refresh-pixels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await res.json();
      const list = data.pixels || [];
      setPixels(list);
      setAccount({
        adAccountId: data.adAccountId || null,
        adAccountName: data.adAccountName || null,
        currentPixelId: data.currentPixelId || null,
      });
      // The saved pick when it is still on the account, else the only pixel.
      setSelectedId((prev) => prev
        || (list.some((p) => p.id === data.currentPixelId) ? data.currentPixelId : null)
        || (list.length === 1 ? list[0].id : null));
    } catch { setError("Couldn't load pixels"); }
    setLoading(false);
  };

  const handleSave = async () => {
    if (!selectedId) return;
    setSaving(true);
    setError(null);
    try {
      // The account the list came from, so the save cannot land anywhere else.
      const res = await fetch("/api/integrations/meta/select-pixel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pixelId: selectedId, planId, adAccountId: account.adAccountId }),
      });
      if (!res.ok) { setError((await res.json()).error || "Couldn't save"); return; }
      setSaved(true);
      window.dispatchEvent(new CustomEvent("meta-pixels-updated"));
    } catch { setError("Something went wrong. Try again."); }
    finally { setSaving(false); }
  };

  if (!isOpen) return null;
  const adAccountName = account.adAccountName;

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
            <ModalHeader onClose={onClose} adAccountName={adAccountName} />
          </div>
        )}

        {saved ? (
          <div className="p-6">
            <SavedScreen
              onDone={onSelect}
              onGoToCampaigns={tutorialActive ? null : onGoToCampaigns}
              adAccountName={adAccountName}
              pixelName={pixels.find((p) => p.id === selectedId)?.name || null}
            />
          </div>
        ) : loading && pixels.length === 0 ? (
          <p className="px-6 py-8 text-[12px] text-slate text-center">Loading pixels…</p>
        ) : pixels.length === 0 ? (
          <div className="p-6 pt-4">
            <NoPixelsState
              onClose={onClose}
              adAccountName={adAccountName}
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
            adAccountName={adAccountName}
            onRefresh={refreshPixels}
            refreshing={loading}
          />
        )}
      </div>
    </div>
    </ModalPortal>
  );
}

function ModalHeader({ onClose, adAccountName }) {
  return (
    <div className="flex items-start justify-between mb-5">
      <div className="space-y-1">
        <h2 className="text-[15px] font-medium text-ink">Default pixel</h2>
        <p className="text-[13px] text-slate leading-snug">
          {adAccountName ? `Pixels on ${adAccountName}. ` : ""}
          Blot tracks purchases, leads and signups with the one you pick.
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
