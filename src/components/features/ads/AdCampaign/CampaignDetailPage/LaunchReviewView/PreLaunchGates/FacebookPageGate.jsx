"use client";

import GateRow from "./GateRow";

export default function FacebookPageGate({ gate }) {
  if (!gate) return null;
  return <GateRow {...gate} />;
}
