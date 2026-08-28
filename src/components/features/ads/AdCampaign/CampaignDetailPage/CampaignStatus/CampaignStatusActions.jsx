"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { OnOffSwitch } from "@/components/ui";
import { actionsForStatus } from "./statusOptions";

/**
 * The campaign's own on/off switch, in the same shape as the ones on every ad
 * set and ad beneath it — one vocabulary for "is this running", whatever level
 * you are looking at.
 *
 * ⚠️ IT STILL CONFIRMS, AND THAT IS NOT AN INCONSISTENCY WITH THE ROWS. Pausing
 * one ad stops one ad. This switch starts or stops the whole tree and every
 * dollar under it, and PRODUCTION-GRADE names launching and killing campaigns as
 * the actions that require approval. A per-ad toggle firing immediately and a
 * campaign toggle asking first is the difference in blast radius, not a
 * difference in the control.
 *
 * ⚠️ NONE OF IT IS UNDONE BY FLIPPING IT BACK — a resumed campaign has already
 * spent, a paused one has already stopped collecting — so the modal says what
 * happens in money terms rather than platform terms.
 *
 * Rendered once per screen, in CampaignHeader, on both surfaces (the plan brief
 * and the live campaign) — beside the status pill it moves, off one source of
 * truth for which action exists. The key always comes from controlKeyFor, never
 * from the status dot.
 */
export default function CampaignStatusActions({
  statusKey,
  status = "idle",
  error = null,
  onAction,
  align = "end",
}) {
  const [pending, setPending] = useState(null);
  const actions = actionsForStatus(statusKey);
  if (!actions.length || !onAction) return null;

  // Exactly one action is ever offered: a campaign is either running or it
  // isn't. Which one it is tells us where the switch currently sits — being
  // offered "pause" means it is on.
  const action = actions[0];
  const busy = status === "busy";
  const on = action.key === "pause";

  const run = async () => {
    const chosen = pending;
    setPending(null);
    if (chosen) await onAction(chosen.key);
  };

  return (
    <div className={`flex flex-col gap-1 ${align === "end" ? "items-end" : "items-start"}`}>
      {/* Mid-change it shows the position that was asked for, not the one Meta
          still reports, so the switch responds on click. runStatusAction holds
          `busy` until Meta has confirmed, and a refusal leaves the key unchanged
          so it snaps back. */}
      {/* No word. This one sits in the header immediately left of the campaign
          name and a status pill that already reads "Live on Meta" / "Paused on
          Meta" — a word here would be that fact a third time on one line. The
          ad set and ad rows keep theirs, because a table cell has nothing else
          nearby saying what "on" means. `label` still names the action for
          screen readers and on hover. */}
      <OnOffSwitch
        on={busy ? !on : on}
        busy={busy}
        onChange={() => setPending(action)}
        label={action.title}
        showWord={false}
      />
      {status === "error" && error && (
        <p className={`max-w-[260px] text-[11px] leading-snug text-apricot-deep ${align === "end" ? "text-right" : ""}`}>
          {error}
        </p>
      )}

      <Modal isOpen={!!pending} onClose={() => setPending(null)} title={pending?.title}>
        <p className="text-[13px] leading-relaxed text-slate">{pending?.body}</p>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={() => setPending(null)}>Cancel</Button>
          <Button size="sm" onClick={run}>{pending?.confirm}</Button>
        </div>
      </Modal>
    </div>
  );
}
