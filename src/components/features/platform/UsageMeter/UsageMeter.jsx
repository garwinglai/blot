"use client";

import { useEffect, useRef, useState } from "react";
import { useClickOutside } from "@/hooks";
import DockButton from "../Dock/DockButton";
import GaugeIcon from "./GaugeIcon";
import UsagePopover from "./UsagePopover";

/**
 * Bottom-left dock button showing credit usage — plan allotment and purchased
 * credits — with a jump into Billing settings.
 */
export default function UsageMeter() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const ref = useRef(null);

  useClickOutside(ref, () => setOpen(false));

  // Fetched on open, and re-fetched on every open so the bars are current after
  // a generation. Costs nothing on page load, when nobody is looking at it.
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    fetch("/api/billing/status")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data) setStatus(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  return (
    <div ref={ref} className={`relative ${open ? "z-50" : ""}`}>
      <DockButton label="Usage" onClick={() => setOpen((v) => !v)} aria-expanded={open}>
        <GaugeIcon />
      </DockButton>

      {open && (
        <UsagePopover status={status} loading={loading && !status} onClose={() => setOpen(false)} />
      )}
    </div>
  );
}
