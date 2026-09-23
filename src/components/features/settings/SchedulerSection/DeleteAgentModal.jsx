"use client";

import { useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";

/**
 * Confirm deleting an agent.
 *
 * ⚠️ REPLACED window.confirm, which was wrong twice over: it renders as an OS alert
 * in the middle of a branded panel — the same mismatch the native dropdowns had — and
 * it cannot show what is actually being deleted or report a failure. This can say
 * which agent, what stops happening, and what stays.
 *
 * ⚠️ WHAT STAYS MATTERS AS MUCH AS WHAT GOES. Deleting an agent stops future reports;
 * it does not delete the reports already written, and it does nothing at all to the
 * campaign. Without saying so, a destructive-sounding button on a screen full of
 * campaign data invites the reader to imagine the worst and not press it.
 *
 * ⚠️ AND IT NAMES WHAT THE OWNER TAKES BACK ON (owner call 2026-09-22). Since Blot now makes
 * an agent with every plan, deleting one is the owner opting OUT of monitoring, and the cost
 * of that is not obvious from a button: nothing will watch the campaign at all, every analysis
 * becomes theirs to run by hand, and the things the agent catches BETWEEN their own checks —
 * spend running away, cost per result spiking, money going out with no conversions — simply go
 * unnoticed. That is worth saying plainly, and worth saying it is not recommended, because a
 * quiet delete is how someone ends up believing they are still being watched.
 */
export default function DeleteAgentModal({ isOpen, schedule, onClose, onConfirm }) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState(null);

  const close = () => {
    if (deleting) return;
    setError(null);
    onClose();
  };

  const confirm = async () => {
    setDeleting(true);
    setError(null);
    try {
      await onConfirm(schedule);
      onClose();
    } catch (err) {
      setError(err.message || "Couldn't delete that agent");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={close}
      title="Delete this agent?"
      maxWidth="max-w-sm"
      // Escape still closes it; only the backdrop is held, so a stray click beside a
      // delete confirm doesn't count as an answer either way.
      closeOnBackdrop={false}
      footer={(
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" onClick={close} disabled={deleting}>Cancel</Button>
          <Button variant="danger-solid" onClick={confirm} loading={deleting}>Delete</Button>
        </div>
      )}
    >
      <p className="text-sm text-ink leading-relaxed">
        Nothing will watch{" "}
        <span className="font-medium">{schedule?.campaigns?.name || "this campaign"}</span>{" "}
        after this. Blot only reads a campaign on a schedule, so with no agent there is no
        schedule and no report.
      </p>
      <p className="mt-2 text-sm text-ink leading-relaxed">
        You would run every analysis yourself, and anything that goes wrong between the times
        you check would go unnoticed. Spend running ahead of plan, cost per result climbing,
        money going out with no results: Blot catches those on its morning read and would not
        see them.
      </p>
      {/* The reassurance still belongs here, and still goes LAST. Leading with it would bury
          the consequence above, which is the half the owner is deciding on. */}
      <p className="mt-2 text-sm text-slate leading-relaxed">
        Reports it has already written stay where they are, and nothing about the campaign
        itself changes. You can set a new agent up at any time.
      </p>
      <p className="mt-3 text-sm font-medium text-apricot-deep">We do not recommend this.</p>
      {error && <p className="mt-3 text-sm text-apricot-deep">{error}</p>}
    </Modal>
  );
}
