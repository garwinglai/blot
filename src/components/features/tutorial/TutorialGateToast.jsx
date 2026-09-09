"use client";

import Toast from "@/components/ui/Toast/Toast";

/**
 * The notice a panel shows when the walkthrough refused an action.
 *
 * ⚠️ ONE COMPONENT SO FIVE PANELS CANNOT SAY IT FIVE WAYS. Each of these refusals
 * is the same rule met in a different room, and an owner who hits two of them
 * should recognise the second. Panels that already own a Toast (the Ad Library)
 * pass the message through theirs instead — see useTutorialGate's `locked`.
 *
 * ⚠️ warn, NOT error. Nothing changed, which is the letter of `error` — but this
 * is a refusal by design, on a panel the walkthrough itself opened. Flashing red
 * at somebody for clicking exactly what we pointed them at reads as their
 * mistake rather than as our timing.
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
