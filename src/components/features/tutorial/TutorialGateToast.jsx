"use client";

import Toast from "@/components/ui/Toast/Toast";

/**
 * The notice a panel shows when the walkthrough refused an action.
 *
 * One component so panels cannot say it five different ways. Panels that
 * already own a Toast (the Ad Library) pass the message through theirs
 * instead, see useTutorialGate's `locked`.
 *
 * `warn`, not `error`: this is a refusal by design, on a panel the
 * walkthrough itself opened, not a mistake the owner made.
 */
export default function TutorialGateToast({ gate }) {
  return (
    <Toast
      message={gate.notice}
      isOpen={!!gate.notice}
      onDismiss={gate.clearNotice}
      tone="warn"
    />
  );
}
