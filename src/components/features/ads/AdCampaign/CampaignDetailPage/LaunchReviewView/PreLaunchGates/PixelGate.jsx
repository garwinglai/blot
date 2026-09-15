"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import GateRow from "./GateRow";

const EVENTS_MANAGER_HREF = "https://www.facebook.com/events_manager2";

// Conversion pixel setup. On modal open we hit /api/integrations/meta/
// refresh-pixels to see what's on the user's ad accounts:
//   - any pixels → picker; user selects and POSTs to /select-pixel
//   - empty       → Events Manager link
//   - fetch fail  → retry + Events Manager fallback
//
// When the user opens Events Manager in a new tab to create a pixel and
// returns, the visibility listener re-runs the check automatically so the
// modal swaps from the empty-state to the picker without the user having
// to close + reopen. A manual "Check again" link is always available as a
// belt-and-braces backup.
//
// Button visibility rule (matches funding/page): only render the gate-row
// CTA when the underlying check returned a CTA. Cascade (Meta not
// connected) returns cta:null and meta_account owns the Connect action.
//
// ⚠️ `locked` drops both the picker and the setup CTA. Selecting a pixel writes
// it into this plan, but a pushed campaign's ad sets keep the pixel they launched
// with, so a later pin would make the plan disagree with Meta.
export default function PixelGate({ gate, onConnected, planId = null, locked = false }) {
  const [modalOpen, setModalOpen] = useState(false);

  if (!gate) return null;
  // Already on Meta: report the pixel, don't offer to swap it.
  if (locked) return <GateRow {...gate} locked />;

  const modal = (
    <Modal
      isOpen={modalOpen}
      onClose={() => setModalOpen(false)}
      title={gate.ok ? "Change pixel" : "Connect a pixel"}
      showCloseButton
      maxWidth="max-w-md"
    >
      <PixelPickerBody
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onConnected={onConnected}
        planId={planId}
        recommended={gate.meta?.recommended || null}
        currentId={gate.meta?.current?.id || null}
      />
    </Modal>
  );

  // Green row: the pixel is settled, but the user can still change their
  // mind — quiet action on the right, same picker, pre-selected to the
  // current pin.
  if (gate.ok) {
    return (
      <>
        <GateRow
          {...gate}
          action={
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="text-[12px] font-medium text-plum hover:underline whitespace-nowrap"
            >
              Change
            </button>
          }
        />
        {modal}
      </>
    );
  }

  const showCta = !!gate.cta;
  const cta = showCta
    ? { label: "Set up pixel", onClick: () => setModalOpen(true) }
    : null;

  return (
    <>
      <GateRow {...gate} cta={cta} />
      {showCta && modal}
    </>
  );
}

function PixelPickerBody({ isOpen, onClose, onConnected, planId, recommended, currentId }) {
  const [loading, setLoading] = useState(false);
  const [pixels, setPixels] = useState([]);
  const [fetchError, setFetchError] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState(null);
  // Track whether we've completed at least one fetch — distinguishes the
  // initial "Checking…" full-screen state from a re-fetch (where we keep
  // the previous content visible and only overlay a small indicator).
  const hasFetchedRef = useRef(false);
  const inFlightRef = useRef(false);
  // Pre-select priority: the pixel this plan is pinned to, then Blot's
  // recommendation. The user's click on Connect is what commits either.
  const recommendedId = currentId || recommended?.id || null;

  const fetchPixels = useCallback(async () => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setLoading(true);
    setFetchError(null);
    try {
      // The plan's own account's pixels, never a merge of every account's.
      const res = await fetch("/api/integrations/meta/refresh-pixels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed (${res.status})`);
      const list = Array.isArray(data?.pixels) ? data.pixels : [];
      setPixels(list);
      // Preserve the user's selection across re-fetches if the pixel they
      // picked is still present. Otherwise pre-select Blot's recommendation
      // (the user's click to Connect is still what commits it).
      setSelectedId((prev) => {
        if (prev && list.some((p) => p.id === prev)) return prev;
        if (recommendedId && list.some((p) => p.id === recommendedId)) return recommendedId;
        return null;
      });
    } catch (err) {
      setFetchError(err?.message || "Couldn't check pixels");
    } finally {
      hasFetchedRef.current = true;
      inFlightRef.current = false;
      setLoading(false);
    }
  }, [recommendedId, planId]);

  // Initial fetch when the modal opens. Resets transient state too.
  useEffect(() => {
    if (!isOpen) return;
    hasFetchedRef.current = false;
    setPixels([]);
    setSelectedId(null);
    setSubmitError(null);
    fetchPixels();
  }, [isOpen, fetchPixels]);

  // Re-fetch on tab return so the user who went to Events Manager to create
  // a pixel sees the picker auto-populate when they come back. Skipped
  // while a submit is in flight to avoid clobbering it.
  useEffect(() => {
    if (!isOpen) return;
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (submitting) return;
      fetchPixels();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [isOpen, submitting, fetchPixels]);

  async function handleConnect() {
    if (!selectedId || submitting || loading) return;
    setSubmitError(null);
    setSubmitting(true);
    try {
      const res = await fetch("/api/integrations/meta/select-pixel", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pixelId: selectedId, planId }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed (${res.status})`);
      // onConnected awaits the SWR refetch. When it resolves gate.ok=true
      // and PixelGate returns early — the Modal unmounts automatically.
      // Calling onClose() guards the case where the gate doesn't flip
      // (e.g., resolution still failed for some reason).
      await onConnected?.();
      onClose();
    } catch (err) {
      setSubmitError(err?.message || "Couldn't connect pixel");
      setSubmitting(false);
    }
  }

  // Full-screen loading for every fetch (initial, manual retry, auto on
  // tab return). Keeps the loading state unambiguous — the user always
  // knows when we're talking to Meta vs showing them their options.
  if (loading) {
    return (
      <div className="py-8 flex flex-col items-center">
        <span className="w-5 h-5 rounded-full border-2 border-slate/40 border-t-plum animate-spin" />
        <p className="text-[12px] text-slate mt-3">
          {hasFetchedRef.current
            ? "Re-checking your ad account…"
            : "Checking your ad account for pixels…"}
        </p>
      </div>
    );
  }

  const hasPixels = pixels.length > 0;
  const showEventsManagerState = fetchError || !hasPixels;

  return showEventsManagerState ? (
    <EmptyOrErrorState fetchError={fetchError} onRetry={fetchPixels} />
  ) : (
    <PickerState
      pixels={pixels}
      selectedId={selectedId}
      onSelect={setSelectedId}
      onConnect={handleConnect}
      submitting={submitting}
      submitError={submitError}
      recommended={recommended}
      currentId={currentId}
    />
  );
}

function EmptyOrErrorState({ fetchError, onRetry }) {
  return (
    <>
      <p className="text-[14px] text-slate leading-relaxed mb-5">
        {fetchError
          ? `Couldn't load pixels (${fetchError}). Create or check your pixel in Meta Events Manager.`
          : "No pixel found on your ad account yet. Create one in Meta Events Manager and install it on your site."}
      </p>
      <a
        href={EVENTS_MANAGER_HREF}
        target="_blank"
        rel="noreferrer noopener"
        className="block w-full text-center text-[13px] font-medium bg-plum text-on-plum hover:bg-plum/90 px-4 py-2.5 rounded-md transition-colors"
      >
        Open Events Manager
      </a>
      <p className="text-[12px] text-slate leading-snug mt-3 text-center">
        Once set up, come back here.{" "}
        <button
          type="button"
          onClick={onRetry}
          className="text-plum hover:underline"
        >
          Check again
        </button>
      </p>
    </>
  );
}

function PickerState({
  pixels,
  selectedId,
  onSelect,
  onConnect,
  submitting,
  submitError,
  recommended,
  currentId,
}) {
  const disabled = submitting;
  return (
    <>
      <p className="text-[13px] text-slate leading-relaxed mb-3">
        Pick the pixel to track conversions for this campaign.
      </p>
      <div className="space-y-2 mb-4 max-h-64 overflow-y-auto">
        {pixels.map((p) => (
          <label
            key={p.id}
            className={`flex items-start gap-3 p-3 rounded-md border transition-colors ${
              disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer"
            } ${
              selectedId === p.id
                ? "border-plum bg-plum/[0.04]"
                : "border-ink/10 hover:bg-coal/[0.02]"
            }`}
          >
            <input
              type="radio"
              name="pixel"
              value={p.id}
              checked={selectedId === p.id}
              onChange={() => onSelect(p.id)}
              disabled={disabled}
              className="mt-0.5 accent-plum"
            />
            <div className="flex-1 min-w-0">
              <p className="text-[13px] font-medium text-ink truncate">
                {p.name || `Pixel ${p.id}`}
                {currentId === p.id ? (
                  <span className="ml-2 text-[10px] font-medium text-slate bg-coal/[0.06] px-1.5 py-0.5 rounded align-middle">
                    Current
                  </span>
                ) : recommended?.id === p.id ? (
                  <span className="ml-2 text-[10px] font-medium text-plum bg-plum/[0.08] px-1.5 py-0.5 rounded align-middle">
                    Recommended
                  </span>
                ) : null}
              </p>
              {currentId !== p.id && recommended?.id === p.id && recommended?.reason && (
                <p className="text-[11px] text-slate truncate">
                  {recommended.reason}
                </p>
              )}
              {p.ad_account_name && (
                <p className="text-[11px] text-slate truncate">
                  {p.ad_account_name}
                </p>
              )}
              <p className="text-[11px] text-slate mt-0.5">
                {pixelStatusLabel(p.status)}
              </p>
            </div>
          </label>
        ))}
      </div>
      {submitError && (
        <p className="text-[12px] text-apricot mb-2">{submitError}</p>
      )}
      <button
        type="button"
        onClick={onConnect}
        disabled={!selectedId || disabled}
        className="w-full inline-flex items-center justify-center gap-2 text-[13px] font-medium bg-plum text-on-plum hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2.5 rounded-md transition-colors"
      >
        {submitting && (
          <span className="w-3 h-3 rounded-full border-2 border-cream border-t-transparent animate-spin" />
        )}
        {submitting ? "Connecting…" : "Connect selected pixel"}
      </button>
      <p className="text-[12px] text-slate leading-snug mt-3 text-center">
        Don&apos;t see your pixel?{" "}
        <a
          href={EVENTS_MANAGER_HREF}
          target="_blank"
          rel="noreferrer noopener"
          className="text-plum hover:underline"
        >
          Open Events Manager
        </a>
      </p>
    </>
  );
}

function pixelStatusLabel(status) {
  if (status === "active") return "Firing";
  if (status === "stale") return "Last fired over 48 hours ago";
  return "Never fired";
}
