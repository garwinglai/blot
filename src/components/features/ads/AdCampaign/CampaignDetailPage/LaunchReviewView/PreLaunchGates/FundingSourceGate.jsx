"use client";

import GateRow from "./GateRow";

export default function FundingSourceGate({ gate }) {
  if (!gate) return null;
  return <GateRow {...gate} />;
}
