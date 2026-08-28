"use client";

import { useState, useCallback, useEffect } from "react";
import { ArrowTopRightOnSquareIcon, ExclamationTriangleIcon } from "@heroicons/react/24/outline";
import Modal from "@/components/ui/Modal/Modal";
import { Button } from "@/components/ui/Button";

/**
 * Meta Custom Audience TOS acceptance modal.
 *
 * Meta requires a one-time legal acceptance before any custom audience can
 * be created on an ad account. The acceptance happens on Facebook Business
 * Manager (Blot can't accept on the user's behalf). After they accept on
 * Facebook, clicking "I've accepted" here records the timestamp client-side
 * — the server-side flag is set authoritatively only when an actual upload
 * succeeds against Meta (see customer-lists/route.js backfill).
 *
 * Self-healing on a lying click: if the user clicks "I've accepted" but
 * hasn't, their next upload returns subcode 1870090, the upload route
 * reverts the flag, and the calling surface re-opens this modal with
 * `errorMessage` set. There's no way to get stuck.
 *
 * @param {string} [errorMessage] — banner shown at the top when re-opened
 *   after a failed upload attempt. e.g. "Meta still isn't recognizing your
 *   acceptance — please complete the steps fully and try again."
 */
export default function MetaCustomAudienceTosModal({ open, onClose, adAccountId, onAccepted, errorMessage }) {
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState(null);
  // TOS-workflow errors returned by the parent's onAccepted handler (e.g.
  // Meta says the user hasn't actually accepted on Facebook). Rendered in
  // the same caution banner as the `errorMessage` prop. Cleared on open.
  const [runtimeBanner, setRuntimeBanner] = useState(null);
  const banner = runtimeBanner || errorMessage;

  useEffect(() => {
    if (open) setRuntimeBanner(null);
  }, [open]);

  const tosUrl = adAccountId
    ? `https://business.facebook.com/ads/manage/customaudiences/tos/?act=${adAccountId.replace(/^act_/, "")}`
    : "https://business.facebook.com/ads/manage/customaudiences/tos/";

  const handleConfirm = useCallback(async () => {
    setConfirming(true);
    setError(null);
    setRuntimeBanner(null);
    try {
      const res = await fetch("/api/integrations/meta/accept-tos", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || "Couldn't save acceptance");
      // Wait for the parent's verification flow before closing. Modal stays
      // open with the "Saving…" button so the user has feedback while the
      // resync runs (1-2s). If the parent returns { error }, surface it
      // here and keep the modal open instead of closing.
      const result = await Promise.resolve(onAccepted?.(data.accepted_at));
      if (result && result.error) {
        setRuntimeBanner(result.error);
        return;
      }
      onClose?.();
    } catch (err) {
      setError(err.message || "Couldn't save acceptance");
    } finally {
      setConfirming(false);
    }
  }, [onAccepted, onClose]);

  return (
    <Modal isOpen={open} onClose={onClose} title="Accept Meta's Custom Audience Terms">
      <div className="space-y-4 text-[13px] text-ink/80 leading-relaxed">
        {banner && (
          <div className="flex items-start gap-2 px-3 py-2 rounded-md border border-apricot/20 bg-apricot/10">
            <ExclamationTriangleIcon className="w-4 h-4 text-apricot mt-0.5 shrink-0" />
            <p className="text-[12px] text-ink/80 leading-snug">{banner}</p>
          </div>
        )}
        <p>
          Meta requires a one-time legal acceptance before you can upload customer
          data as a custom audience. This is handled by Meta on Facebook Business
          Manager — Blot can't accept on your behalf.
        </p>
        <ol className="list-decimal pl-5 space-y-1.5">
          <li>Open Meta's Custom Audience Terms page (link below).</li>
          <li>Accept the terms on Facebook.</li>
          <li>Come back here and click <span className="font-medium">I've accepted</span>.</li>
        </ol>
        <a
          href={tosUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border border-ink/25 bg-transparent text-ink text-[13px] font-medium hover:bg-ink/5 hover:border-ink/40 transition-colors"
        >
          Open Meta's terms page
          <ArrowTopRightOnSquareIcon className="w-3.5 h-3.5" />
        </a>
        {error && (
          <p className="text-[12px] text-apricot-deep bg-apricot/10 border border-apricot/50/20 rounded-md px-3 py-2">
            {error}
          </p>
        )}
      </div>
      <div className="flex items-center justify-end gap-4 pt-4 mt-4 border-t border-slate/10">
        <button
          type="button"
          onClick={onClose}
          disabled={confirming}
          className="text-[12px] text-slate hover:text-slate transition-colors disabled:opacity-50"
        >
          Cancel
        </button>
        <Button
          variant="primary"
          size="sm"
          onClick={handleConfirm}
          disabled={confirming}
        >
          {confirming ? "Verifying with Meta…" : "I've accepted"}
        </Button>
      </div>
    </Modal>
  );
}
