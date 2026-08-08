"use client";

import { useEffect, useState } from "react";
import { Button, Modal } from "@/components/ui";
import DeleteAccountWarning, { daysLeft } from "./DeleteAccountWarning";

const isSubscribed = (status) =>
  !!status &&
  status.plan !== "free" &&
  (status.subscriptionStatus === "active" || status.subscriptionStatus === "canceling");

/**
 * Confirm deleting the account. A paying user gets a different conversation from
 * a free one: deletion ends their subscription immediately, forfeiting days they
 * already paid for, so they have to acknowledge that explicitly and are offered
 * the cancel-instead path first.
 *
 * The consent box is a speed bump, not a safeguard — the server cancels the
 * subscription before deleting either way, whatever the client sends.
 */
export default function DeleteAccountModal({ isOpen, onClose, onConfirm, loading, onGoToBilling }) {
  const [status, setStatus] = useState(null);
  // Starts true so the very first paint is already the checking state. Starting
  // false would render an enabled Delete button for a frame, which is exactly
  // long enough for a fast click to land before the warning exists.
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [checkFailed, setCheckFailed] = useState(false);
  const [consented, setConsented] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setConsented(false);
    setCheckFailed(false);
    setLoadingStatus(true);
    let live = true;
    fetch("/api/billing/status")
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error("status"))))
      .then((data) => {
        if (!live) return;
        setStatus(data);
      })
      .catch(() => {
        if (!live) return;
        setStatus(null);
        setCheckFailed(true);
      })
      .finally(() => live && setLoadingStatus(false));
    return () => {
      live = false;
    };
  }, [isOpen]);

  const subscribed = isSubscribed(status);
  const days = subscribed ? daysLeft(status.renewsOn) : 0;
  const blocked = subscribed && !consented;

  return (
    <Modal
      isOpen={isOpen}
      onClose={loading ? () => {} : onClose}
      title="Delete account"
      maxWidth="max-w-md"
    >
      <p className="text-sm leading-relaxed text-slate">
        This permanently deletes your account and all your data. It can&apos;t be undone.
      </p>

      {/* Until the plan is known there is no warning to write, which is why the
          Delete button below stays busy for exactly as long as this does. */}
      {loadingStatus ? (
        <p className="mt-4 flex items-center gap-2 text-sm text-slate">
          <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-slate/30 border-t-slate" />
          Checking your subscription
        </p>
      ) : checkFailed ? (
        // Fail open, but say so. The server ends the subscription before deleting
        // either way, so blocking here would only trap free users on an API hiccup.
        <p className="mt-4 text-sm leading-relaxed text-slate">
          We couldn&apos;t check your subscription. If you have one, deleting ends it now
          and you won&apos;t be charged again.
        </p>
      ) : subscribed ? (
        <div className="mt-4">
          <DeleteAccountWarning status={status} onGoToBilling={onGoToBilling} />

          <label className="mt-4 flex cursor-pointer items-start gap-2.5 text-sm text-ink">
            <input
              type="checkbox"
              checked={consented}
              onChange={(e) => setConsented(e.target.checked)}
              className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer accent-plum"
            />
            <span className="leading-relaxed">
              I understand my subscription ends now
              {days > 0 ? `, even though I have ${days} ${days === 1 ? "day" : "days"} left on it` : ""}
              .
            </span>
          </label>
        </div>
      ) : null}

      {/* Backing out stays available while we check — only an in-flight deletion
          locks it. Delete spins instead of just going grey, so the disabled state
          reads as "working", not "broken", and a fast clicker can't get a
          subscription deleted before the warning has rendered. */}
      <div className="mt-6 flex justify-end gap-3">
        <Button variant="ghost" onClick={onClose} disabled={loading}>
          Cancel
        </Button>
        <Button
          variant="danger"
          loading={loading || loadingStatus}
          disabled={blocked}
          onClick={onConfirm}
        >
          {loadingStatus ? "Checking your account" : "Delete account"}
        </Button>
      </div>
    </Modal>
  );
}
