"use client";

import GateRow from "./GateRow";

// An ad with no link, on a campaign Meta sends to a page. Like LeadFormGate it collects
// nothing here: the link goes in the ad's Destination field, so the button opens the
// first ad that is missing one.
export default function DestinationGate({ gate, onGoToAd = null, locked = false, label = null }) {
  if (!gate) return null;
  if (locked || gate.ok) return <GateRow {...gate} label={label} locked={locked} />;

  const first = gate.meta?.missing_ad_indexes?.[0];
  const cta = onGoToAd && first != null
    ? { label: gate.cta?.label || "Add the link", onClick: () => onGoToAd(first) }
    : null;

  return <GateRow {...gate} label={label} cta={cta} />;
}
