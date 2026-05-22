"use client";

import GateRow from "./GateRow";

/**
 * Hard gate row for the Meta ad account connection.
 *
 * Props: gate — { id, ok, severity, title, detail, cta }
 * Passed straight through to GateRow; this thin wrapper exists to keep
 * the orchestrator's render simple (one component per gate id).
 */
export default function MetaAccountGate({ gate }) {
  if (!gate) return null;
  return <GateRow {...gate} />;
}
