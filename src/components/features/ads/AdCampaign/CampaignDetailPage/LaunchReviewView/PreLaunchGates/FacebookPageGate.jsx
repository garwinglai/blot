"use client";

import { useState } from "react";
import GateRow from "./GateRow";
import GatePickerModal from "./GatePickerModal";
import { useGatePicker } from "@/hooks/launch/useGatePicker";

// Facebook page gate — a pure READINESS check now. Which page the ads post as is
// chosen on the Campaign tab's Identity row (per-plan), so this no longer offers
// a "Change" picker (that was a second page picker writing a different field).
// It stays a check that a usable page exists, and keeps the first-time connect
// path: an account with NO page can still pick one here, since Campaign Identity
// has nothing to choose from until the account has at least one page.
// onConnected refreshes the launch checks after that first-time selection.
// `locked` (plan already pushed) drops that connect path too — the launched ads
// already post as a page, and picking one now would not reach them.
export default function FacebookPageGate({ gate, onConnected, locked = false }) {
  const [open, setOpen] = useState(false);

  const picker = useGatePicker({
    isOpen: open,
    listUrl: "/api/integrations/meta/refresh-pages",
    extractItems: (d) => (Array.isArray(d?.pages) ? d.pages : []),
    extractCurrent: (d) => d?.currentPageId || null,
    selectUrl: "/api/integrations/meta/select-page",
    buildSelectBody: (id) => ({ pageId: id }),
    onDone: onConnected,
    onClose: () => setOpen(false),
  });

  if (!gate) return null;
  if (locked) return <GateRow {...gate} locked />;

  // Connected: readiness satisfied — plain green row. Picking WHICH page happens
  // in Campaign › Identity.
  if (gate.ok) return <GateRow {...gate} />;

  // Not connected (first-time): offer to connect/pick a page, since the account
  // needs at least one before Campaign Identity can choose.
  const cta = gate.cta ? { label: gate.cta?.label || "Pick a page", onClick: () => setOpen(true) } : null;
  return (
    <>
      <GateRow {...gate} cta={cta} />
      {gate.cta && (
        <GatePickerModal
          isOpen={open}
          onClose={() => setOpen(false)}
          title="Pick a Facebook page"
          prompt="Pick the page your ads and lead forms run from. You can change it per campaign later in the Identity setting."
          noun="page"
          emptyHint="Create one in Meta Business Suite, then check again."
          picker={picker}
        />
      )}
    </>
  );
}
