"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import GateRow from "./GateRow";

const META_BILLING_HREF =
  "https://business.facebook.com/billing_hub/payment_methods";

// Funding source is configured offsite — Meta has no API to attach a
// payment method, so the gate's CTA opens a modal that points the user at
// Meta's billing hub. No in-app steps, just one short explanation and the
// link. SWR's revalidateOnFocus catches the user when they return from
// Meta, so the row auto-flips green once Meta reflects the new method.
export default function FundingSourceGate({ gate, locked = false }) {
  const [modalOpen, setModalOpen] = useState(false);

  if (!gate) return null;
  // Pushed: a record, not a to-do. A lapsed card on a LIVE campaign is real, but
  // it belongs to the campaign's own health surfaces — this page stops acting.
  if (locked) return <GateRow {...gate} locked />;
  if (gate.ok) return <GateRow {...gate} />;

  // Button visibility rule: only render when the underlying check returned
  // a CTA. The route's cascade (Meta not connected) returns cta:null, and
  // the meta_account row already owns the "Connect Meta" action.
  const showCta = !!gate.cta;
  const cta = showCta
    ? { label: "Add payment method", onClick: () => setModalOpen(true) }
    : null;

  return (
    <>
      <GateRow {...gate} cta={cta} />
      {showCta && (
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title="Add a payment method"
        showCloseButton
        maxWidth="max-w-md"
      >
        <p className="text-[14px] text-slate leading-relaxed mb-5">
          Meta requires a payment method on your ad account before campaigns
          can run. Add one in Meta&apos;s billing hub.
        </p>
        <a
          href={META_BILLING_HREF}
          target="_blank"
          rel="noreferrer noopener"
          className="block w-full text-center text-[13px] font-medium bg-plum text-cream hover:bg-plum/90 px-4 py-2.5 rounded-md transition-colors"
        >
          Open Meta Billing
        </a>
        <p className="text-[12px] text-slate/70 leading-snug mt-3 text-center">
          Once connected, come back here and click Refresh.
        </p>
      </Modal>
      )}
    </>
  );
}
