"use client";

import { useEffect, useRef, useState } from "react";
import { useClickOutside } from "@/hooks";
import DockButton from "../Dock/DockButton";
import GaugeIcon from "./GaugeIcon";
import UsagePopover from "./UsagePopover";


/**
 * Bottom-left dock button: credit usage.
 *
 * It used to carry a second tab, a pulsing ring and a "Your challenge" label for
 * the money-back challenge. That offer was retired on 2026-09-01 and all of it
 * is gone — component, routes, copy and progress fetch. This is one panel now,
 * and the usage call only fires when the popover opens.
 */
export default function UsageMeter() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(false);
  const ref = useRef(null);

  useClickOutside(ref, () => setOpen(false));




  const toggle = () => setOpen((wasOpen) => !wasOpen);

  return (
    <div ref={ref} className={`relative ${open ? "z-50" : ""}`}>

      <DockButton
        label="Usage"
        onClick={toggle}
        aria-expanded={open}
      >
        <GaugeIcon />
      </DockButton>

      {open && (
        <UsagePopover
          status={status}
          loading={loading && !status}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}
