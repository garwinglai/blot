"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import GateRow from "./GateRow";

// Instant Form completion. Meta mandates a privacy policy URL to create a lead
// form, so the form isn't prefilled at build — the user supplies the URL here
// and we create + attach the form (name + email). Until then this is a hard,
// blocking gate: the launch button stays disabled and the required field wears
// a red asterisk. Green once the form is attached.
export default function LeadFormGate({ gate, onConnected, planId = null }) {
  const [open, setOpen] = useState(false);

  if (!gate) return null;

  // Settled: the form is attached. Show which one; editing questions is a
  // separate step in the creative tab.
  if (gate.ok) {
    return <GateRow {...gate} />;
  }

  const cta = gate.cta ? { label: gate.cta.label || "Complete form", onClick: () => setOpen(true) } : null;

  return (
    <>
      <GateRow {...gate} cta={cta} />
      <Modal isOpen={open} onClose={() => setOpen(false)} title="Complete your lead form" showCloseButton maxWidth="max-w-md">
        <LeadFormBody planId={planId} onClose={() => setOpen(false)} onConnected={onConnected} />
      </Modal>
    </>
  );
}

function LeadFormBody({ planId, onClose, onConnected }) {
  const [privacyUrl, setPrivacyUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const valid = /^https?:\/\/.+/i.test(privacyUrl.trim());

  async function handleSubmit() {
    if (!valid || submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await fetch(`/api/plans/${planId}/lead-form`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ privacyPolicyUrl: privacyUrl.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.error || `Failed (${res.status})`);
      await onConnected?.();
      onClose();
    } catch (err) {
      setError(err?.message || "Couldn't create the form");
      setSubmitting(false);
    }
  }

  return (
    <>
      <p className="text-[13px] text-slate leading-relaxed mb-4">
        Your ad uses a Meta Instant Form to collect name and email inside the ad. Meta requires a link to your
        privacy policy before the form can run.
      </p>
      <label className="block text-[12px] font-medium text-ink mb-1.5">
        Privacy policy URL <span className="text-apricot">*</span>
      </label>
      <input
        type="url"
        inputMode="url"
        value={privacyUrl}
        onChange={(e) => setPrivacyUrl(e.target.value)}
        placeholder="https://yoursite.com/privacy"
        disabled={submitting}
        className="w-full text-[13px] text-ink border border-ink/15 rounded-md px-3 py-2 mb-1 focus:outline-none focus:border-plum disabled:opacity-60"
      />
      <p className="text-[11px] text-slate/70 mb-4">Paste the public page on your site that describes how you handle people&apos;s data.</p>
      {error && <p className="text-[12px] text-apricot mb-2">{error}</p>}
      <button
        type="button"
        onClick={handleSubmit}
        disabled={!valid || submitting}
        className="w-full inline-flex items-center justify-center gap-2 text-[13px] font-medium bg-plum text-cream hover:bg-plum/90 disabled:opacity-50 disabled:cursor-not-allowed px-4 py-2.5 rounded-md transition-colors"
      >
        {submitting && <span className="w-3 h-3 rounded-full border-2 border-cream border-t-transparent animate-spin" />}
        {submitting ? "Creating form…" : "Create lead form"}
      </button>
    </>
  );
}
