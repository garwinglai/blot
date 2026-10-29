"use client";

import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import ChecklistRow from "../LaunchProgressModal/ChecklistRow";

/**
 * A live change's steps on Meta, ticking as the server reports each one — the launch
 * checklist (LaunchProgressModal), for edits. Changing a live ad takes Meta four calls and
 * 10-20 seconds; a spinner that long reads as stuck.
 *
 * phase: "running" (not dismissable, the change is in flight) | "done" | "error"
 *
 * @param {{ open: boolean, title: string, steps: Array<{key, label, detail}>, stages: Object,
 *   phase: string, error?: string|null, doneNote?: string|null, onClose: Function }} props
 */
export default function LiveEditProgress({ open, title, steps = [], stages = {}, phase, error = null, doneNote = null, onClose }) {
  const running = phase === "running";
  const rows = steps.map((s) => ({ ...s, state: stages[s.key]?.state || "pending" }));
  return (
    <Modal
      isOpen={open}
      onClose={running ? () => {} : onClose}
      maxWidth="max-w-md"
      showCloseButton={!running}
      closeOnBackdrop={!running}
      closeOnEscape={!running}
    >
      <div className="space-y-5">
        <div>
          <h3 className="text-[15px] font-semibold text-ink">
            {phase === "done" ? "Updated on Meta" : phase === "error" ? "Meta did not take the change" : title}
          </h3>
          <p className="mt-1 text-[13px] text-slate">
            {phase === "done"
              ? doneNote
              : phase === "error"
                ? error
                : "This usually takes 10 to 20 seconds. Keep this open until it finishes."}
          </p>
        </div>
        <div className="space-y-4">
          {rows.map((s) => (
            <ChecklistRow
              key={s.key}
              label={s.label}
              detail={s.detail}
              state={phase === "error" && s.state === "active" ? "held" : s.state}
            />
          ))}
        </div>
        {!running && (
          <div className="flex justify-end">
            <Button variant="primary" size="sm" onClick={onClose}>Close</Button>
          </div>
        )}
      </div>
    </Modal>
  );
}
