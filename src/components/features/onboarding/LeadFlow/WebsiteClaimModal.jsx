"use client";

import { useState } from "react";
import { Modal, TextArea, LoadingSpinner } from "@/components/ui";
import { hostOf } from "@/lib/utils/webUrl";

/**
 * "Someone else has my website." The one door out of the claimed-domain wall.
 *
 * ⚠️ THIS IS A DISPUTE FORM, NOT A CONTACT FORM, and the difference is that the
 * person filling it in has already been refused something. They are the likelier
 * of the two parties to be the real owner of the business — a squatter does not
 * usually write in — so the tone assumes good faith and the copy promises a
 * human, not a ticket number.
 *
 * ⚠️ IT POSTS TO THE EXISTING /api/contact, WHICH ALREADY MAILS team@blot.dev
 * with a replyTo of the sender. A second endpoint and a second email template
 * for the same job is the thing to avoid here; the website rides in the message
 * body so the reply lands in the same inbox as every other question.
 */
export default function WebsiteClaimModal({ isOpen, onClose, email, websiteUrl }) {
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);

  const host = hostOf(websiteUrl);

  const handleSend = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          // ⚠️ THE DOMAIN LEADS THE BODY so the team can find every one of these
          // by searching one phrase. The subject line is the shared contact
          // subject and does not carry it.
          message: `Website access request for ${host}\n\nFrom: ${email}\n\n${message.trim() || "(no message)"}`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Couldn't send that. Try again.");
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={sent ? "Message sent" : "Contact us"} showCloseButton>
      {sent ? (
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-ink">
            Thanks. We have your message about {host} and we will reply to {email}.
          </p>
          <button
            type="button"
            onClick={onClose}
            className="rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper transition-opacity hover:opacity-90"
          >
            Close
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-sm leading-relaxed text-slate">
            {host} is already set up on another Blot account. If that should not be the case, tell
            us what happened and we will look into it. We reply to {email}.
          </p>
          <TextArea
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            placeholder="I own this website and did not set up this account."
            rows={4}
            maxLength={2000}
          />
          {error && <p className="text-sm text-apricot">{error}</p>}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSend}
              disabled={busy}
              className="inline-flex items-center gap-2 rounded-md bg-ink px-4 py-2 text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {busy && <LoadingSpinner size="xs" colorClass="border-paper/30 border-t-paper" />}
              {busy ? "Sending" : "Send message"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-md border border-silver/40 px-4 py-2 text-sm font-medium text-ink transition-colors hover:bg-paper"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
