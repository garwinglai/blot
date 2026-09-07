"use client";

import { useRef, useState } from "react";
import { useClickOutside } from "@/hooks";
import { useBillingStatus, preloadBillingStatus } from "@/hooks/billing/useBillingStatus";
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
  // Sticky: once the pointer has reached this row we keep the numbers cached for
  // the rest of the session, so the second open is free too.
  const [wanted, setWanted] = useState(false);
  const ref = useRef(null);

  useClickOutside(ref, () => setOpen(false));
  // The popover hangs off the rail's right edge, so reaching it takes the pointer
  // out of the rail. Pin the rail open until it closes.
  useRailMenu("usage", open);

  /**
   * ⚠️ IT USED TO FETCH ON EVERY OPEN, THROUGH A RAW useEffect WITH NO CACHE, and
   * that was the slowest click in the rail. `/api/billing/status` authenticates,
   * reads the DB, then makes up to two sequential Stripe calls — so every single
   * open of this popover sat on a Stripe round trip, and the billing panel made
   * the identical request again without either being able to see the other's
   * answer.
   *
   * One shared SWR key now. Re-opening paints the last numbers immediately and
   * revalidates behind them, which is what the old comment wanted ("current after
   * a generation has spent credits") without the wait.
   *
   * ⚠️ `status` NULL AFTER LOADING IS STILL THE ERROR BRANCH — the popover has no
   * separate one, and it says "couldn't load usage". Keep it that way.
   */
  const { status, isLoading: loading } = useBillingStatus({ enabled: wanted || open });

  // Hovering the row is the head start. By the time the click lands the request
  // is usually already back, so the popover opens on numbers instead of on a
  // spinner. preload fills the same SWR key the hook above reads.
  const warm = () => {
    if (wanted) return;
    setWanted(true);
    preloadBillingStatus();
  };

  const toggle = () => {
    warm();
    setOpen((wasOpen) => !wasOpen);
  };

  return (
    <div ref={ref} className={`relative ${open ? "z-50" : ""}`}>

      <RailRow
        label="Usage"
        onClick={toggle}
        onMouseEnter={warm}
        onFocus={warm}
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
