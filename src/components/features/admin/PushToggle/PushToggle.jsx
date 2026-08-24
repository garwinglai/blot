"use client";

/**
 * Turn signup notifications on for THIS device, and prove they work.
 *
 * Lives in the admin top bar so it is reachable from every admin page, and so
 * the state is always visible — the failure mode this guards against is
 * believing you are being notified when you aren't, which looks exactly like a
 * quiet week.
 */
import { usePushSubscription } from "@/hooks/admin/usePushSubscription";

const LINK = "text-sm text-ink/70 hover:text-ink/50 active:text-ink/40 transition-colors";

export default function PushToggle() {
  const { status, busy, error, enable, disable, sendTest } = usePushSubscription();

  // Nothing to offer and nothing to fix — say nothing rather than showing a
  // dead control.
  if (status === "loading" || status === "unsupported") return null;

  if (status === "unconfigured") {
    return (
      <span className="text-xs text-slate" title="VAPID keys are missing from the environment.">
        Notifications unavailable
      </span>
    );
  }

  if (status === "denied") {
    return (
      <span
        className="text-xs text-slate"
        title="This browser is blocking notifications. Allow them for blot.dev in your browser or Android settings, then reload."
      >
        Notifications blocked
      </span>
    );
  }

  if (status === "off") {
    return (
      <div className="flex items-center gap-2">
        <button type="button" onClick={enable} disabled={busy} className={`${LINK} disabled:opacity-50`}>
          {busy ? "Turning on..." : "Turn on notifications"}
        </button>
        {error && <span className="text-xs text-apricot-deep">{error}</span>}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      <span className="flex items-center gap-1.5 text-xs text-slate">
        <span className="size-1.5 rounded-full bg-sage" aria-hidden />
        Notifications on
      </span>
      <button type="button" onClick={sendTest} disabled={busy} className={`${LINK} disabled:opacity-50`}>
        {busy ? "Sending..." : "Test"}
      </button>
      <button type="button" onClick={disable} disabled={busy} className={`${LINK} disabled:opacity-50`}>
        Turn off
      </button>
      {error && <span className="text-xs text-apricot-deep">{error}</span>}
    </div>
  );
}
