"use client";

import GateRow from "./GateRow";

// Instant Form completion pointer. The form is configured in the Creatives
// tab's Destination editor (config + live Meta-style preview) — not here. When
// it's unfinished (Meta needs a privacy policy before a lead form can run) this
// row blocks launch and sends the user to that editor with "Go to form". It
// does NOT collect anything inline, so the review tab stays a read-only
// pre-flight and there's exactly one place to edit the form.
export default function LeadFormGate({ gate, onGoToForm = null, locked = false }) {
  if (!gate) return null;
  if (locked) return <GateRow {...gate} locked />;
  if (gate.ok) return <GateRow {...gate} />;

  const cta =
    gate.cta && onGoToForm
      ? { label: gate.cta.label || "Go to form", onClick: onGoToForm }
      : null;

  return <GateRow {...gate} cta={cta} />;
}
