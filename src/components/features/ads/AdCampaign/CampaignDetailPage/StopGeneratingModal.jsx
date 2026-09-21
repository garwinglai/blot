"use client";

import { Modal, Button } from "@/components/ui";

/**
 * The shield on Stop.
 *
 * Stop sits inside the footer beside Review, a few pixels from the control the owner
 * actually reaches for, and it is the one button here that destroys work in progress.
 * An accidental click used to end the batch outright, with no way back except asking
 * Blot to build the ads again from scratch.
 *
 * ⚠️ THE COPY IS THE ROUTE'S REAL BEHAVIOUR, NOT A GENERIC WARNING. Cancel is
 * cooperative (see cancel-generation/route.js): finished ads are kept, the image
 * already in flight still lands and is still charged, and only the boxes Blot has not
 * started are skipped. Saying "this can't be undone" would be scarier than the truth;
 * saying "nothing is lost" would be a lie about the credits.
 */
export default function StopGeneratingModal({ isOpen, onCancel, onConfirm, remaining = 0 }) {
  return (
    <Modal isOpen={isOpen} onClose={onCancel} title="Stop generating ads?">
      <div className="px-1">
        <p className="text-sm text-slate mb-3">
          {remaining > 0
            ? `The ads that have finished are kept. The ${remaining === 1 ? "one" : `${remaining}`} still to come ${remaining === 1 ? "won't be" : "won't be"} built.`
            : "The ads that have finished are kept. Anything Blot hasn't started won't be built."}
        </p>
        <p className="text-sm text-slate mb-5">
          The ad Blot is part-way through still finishes and still costs its credits, because
          the image is already being made. You can ask Blot to build the rest later.
        </p>
        <div className="flex justify-end gap-2">
          <Button variant="ghost" size="sm" onClick={onCancel}>
            Keep generating
          </Button>
          <Button variant="danger-solid" size="sm" onClick={onConfirm}>
            Stop generating
          </Button>
        </div>
      </div>
    </Modal>
  );
}
