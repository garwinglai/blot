"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { DONE_FOR_YOU } from "@/content/doneForYou";
import { DoneForYouModal } from "@/components/features/doneForYou/DoneForYouForm";

/**
 * The done-for-you offer inside Billing, under the plans. Same form as the
 * pricing page, pre-filled from the account so asking is close to one click.
 * Shown to everyone, subscribed or not: a Pro user who is out of time is
 * exactly who this is for.
 */
export default function DoneForYouSection() {
  const [open, setOpen] = useState(false);

  return (
    <div className="flex items-start justify-between gap-6 rounded-2xl border border-silver/30 p-5">
      <div className="min-w-0">
        <div className="font-medium text-ink">{DONE_FOR_YOU.label}</div>
        <div className="mt-1 text-sm text-slate">
          {DONE_FOR_YOU.pitch}. Starting at ${DONE_FOR_YOU.priceFromUsd} a month.
        </div>
      </div>
      <Button variant="outline-plum" className="shrink-0" onClick={() => setOpen(true)}>
        {DONE_FOR_YOU.cta}
      </Button>
      <DoneForYouModal isOpen={open} onClose={() => setOpen(false)} prefill origin="billing" />
    </div>
  );
}
