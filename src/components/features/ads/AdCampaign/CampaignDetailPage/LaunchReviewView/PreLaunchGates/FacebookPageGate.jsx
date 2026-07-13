"use client";

import { useState } from "react";
import GateRow from "./GateRow";
import GatePickerModal from "./GatePickerModal";
import { useGatePicker } from "@/hooks/launch/useGatePicker";

// Facebook page gate. The page drives every creative + the Instant Form lead
// path. Users pick from a modal list of their advertisable pages (no OAuth
// re-run) — for both the initial selection and later changes. onConnected
// refreshes the launch checks so the row flips after a change.
export default function FacebookPageGate({ gate, onConnected }) {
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

  const modal = (
    <GatePickerModal
      isOpen={open}
      onClose={() => setOpen(false)}
      title={gate.ok ? "Change Facebook page" : "Pick a Facebook page"}
      prompt="Pick the page your ads and lead forms run from."
      noun="page"
      emptyHint="Create one in Meta Business Suite, then check again."
      picker={picker}
    />
  );

  // Green row: settled, but changeable — quiet "Change" on the right.
  if (gate.ok) {
    return (
      <>
        <GateRow
          {...gate}
          action={
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="text-[12px] font-medium text-plum hover:underline whitespace-nowrap"
            >
              Change
            </button>
          }
        />
        {modal}
      </>
    );
  }

  const cta = gate.cta ? { label: gate.cta?.label || "Pick a page", onClick: () => setOpen(true) } : null;
  return (
    <>
      <GateRow {...gate} cta={cta} />
      {gate.cta && modal}
    </>
  );
}
