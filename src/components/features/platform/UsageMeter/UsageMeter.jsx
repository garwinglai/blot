"use client";

import { useEffect, useRef, useState } from "react";
import { useClickOutside } from "@/hooks";
import RailRow from "../AppRail/RailRow";
import { useRailMenu } from "../AppRail/RailContext";
import GaugeIcon from "./GaugeIcon";
import UsagePopover from "./UsagePopover";


/**
 * Credit usage, at the foot of the left rail.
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
  // The popover hangs off the rail's right edge, so reaching it takes the pointer
  // out of the rail. Pin the rail open until it closes.
  useRailMenu("usage", open);

  /**
   * Fetched on open, and re-fetched on EVERY open so the bars are current after a
   * generation has spent credits. Costs nothing on page load, when nobody is
   * looking at it.
   *
   * ⚠️ THIS IS WHAT THE POPOVER MEANS BY "COULDN'T LOAD USAGE" — there is no
   * separate error state. `status` null after loading finishes IS the error
   * branch, so deleting this effect doesn't blank the popover, it makes it lie
   * about a failed request. That is exactly what happened: the money-back
   * challenge cleanup (c1f88c72) removed both effects in this component, and only
   * one of them belonged to the challenge.
   */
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

  const toggle = () => setOpen((wasOpen) => !wasOpen);

  return (
    <div ref={ref} className={`relative ${open ? "z-50" : ""}`}>

      <RailRow
        label="Usage"
        onClick={toggle}
        aria-expanded={open}
      >
        <GaugeIcon className="h-[18px] w-[18px]" />
      </RailRow>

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
