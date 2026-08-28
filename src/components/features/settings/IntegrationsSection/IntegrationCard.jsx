"use client";

import { ArrowPathIcon } from "@heroicons/react/24/outline";
import { AnimatedBorder, AnimatedDots } from "@/components/ui";
import { formatLastSynced } from "../utils";
import MetaPixelInfo from "./MetaPixelInfo";

export default function IntegrationCard({ integration, handlers, connecting, disconnecting }) {
  const { name, description, logo, status, userIntegration } = integration;
  const isConnected = status === "connected";
  // Meta gets its header/body divider for free from the pixel block; other
  // connected cards need an explicit line in the same spot to match.
  const showPixelBlock = integration.id === "meta" && userIntegration?.ad_account_id;

  return (
    <div className={`relative rounded-md p-4 h-full flex flex-col transition-colors ${getStyles(status, connecting, disconnecting)}`}>
      {isConnected && !connecting && !disconnecting && <AnimatedBorder />}

      <div className="relative flex items-center gap-3">
        <img src={logo} alt={`${name} logo`} className={`w-10 h-10 object-contain transition-opacity ${connecting ? "animate-pulse" : disconnecting ? "opacity-60" : ""}`} />
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-medium text-ink">{name}</h3>
          <StatusLabel status={status} username={userIntegration?.platform_username} connecting={connecting} disconnecting={disconnecting} />
          {isConnected && !connecting && !disconnecting && (
            <p className="text-xs text-slate">
              {userIntegration?.last_synced_at
                ? `Synced ${formatLastSynced(userIntegration.last_synced_at)}`
                : `Connected ${formatLastSynced(userIntegration?.connected_at)}`}
            </p>
          )}
        </div>
      </div>

      {isConnected && !connecting && !disconnecting && !showPixelBlock && (
        <div className="relative mt-3 border-t border-slate/15" />
      )}

      {!isConnected && !connecting && <p className="relative text-xs text-slate mt-2 flex-1">{description}</p>}

      {connecting && (
        <p className="relative text-xs text-plum/80 mt-2 flex-1 leading-snug">
          Hang tight — finishing the handshake with {name}. This usually takes a few seconds.
        </p>
      )}

      {disconnecting && (
        <p className="relative text-xs text-slate mt-2 flex-1 leading-snug">
          Disconnecting {name}…
        </p>
      )}

      {isConnected && integration.id === "meta" && userIntegration?.ad_account_id && !connecting && !disconnecting && (
        <MetaPixelInfo metadata={userIntegration.metadata} onSelectPixel={() => handlers.onSelectPixel?.(integration)} />
      )}

      <ActionButtons integration={integration} handlers={handlers} status={status} connecting={connecting} disconnecting={disconnecting} />
    </div>
  );
}

function getStyles(status, connecting, disconnecting) {
  // Loading states take precedence so the card visibly shifts into a "working
  // on it" state regardless of where it started. Plum is the brand accent —
  // a tinted background + plum border reads as active, not disabled (the old
  // opacity-70 fade made the card feel dead during a multi-second OAuth).
  if (connecting) return "border border-plum/50 bg-plum/[0.06] shadow-[0_0_0_3px_rgba(123,76,121,0.08)]";
  if (disconnecting) return "border border-slate/30 bg-slate/[0.03]";
  if (status === "coming_soon") return "bg-silver/30 opacity-50";
  if (status === "connected") return "";
  if (status === "needs_reconnection") return "border border-apricot/50/50 bg-apricot/10/50";
  if (status === "setup_required") return "border border-apricot/50 bg-apricot/5";
  if (status === "select_account") return "border border-plum/50 bg-plum/5";
  return "border border-slate/30";
}

function StatusLabel({ status, username, connecting, disconnecting }) {
  if (connecting) {
    return (
      <span className="inline-flex items-center gap-1.5 mt-0.5 px-2 py-0.5 rounded-full bg-plum/15 text-plum text-[11px] font-semibold">
        <ArrowPathIcon className="w-3 h-3 animate-spin" />
        Connecting
      </span>
    );
  }
  if (disconnecting) {
    return (
      <span className="inline-flex items-center gap-1.5 mt-0.5 text-[11px] font-medium text-slate">
        <ArrowPathIcon className="w-3 h-3 animate-spin" />
        Disconnecting
      </span>
    );
  }
  if (status === "coming_soon") return <span className="text-xs text-slate">Coming soon</span>;
  if (status === "connected" && username) return <p className="text-xs text-slate truncate">Connected as {username}</p>;
  if (status === "needs_reconnection") return <span className="text-xs text-apricot-deep">Connection expired</span>;
  if (status === "setup_required") return <span className="text-xs text-apricot">Setup required</span>;
  if (status === "select_account") return <span className="text-xs text-plum">Select ad account</span>;
  return null;
}

function ActionButtons({ integration, handlers, status, connecting, disconnecting }) {
  if (status === "coming_soon") return null;

  if (status === "needs_reconnection") {
    return (
      <div className="relative mt-3">
        <button onClick={() => handlers.onConnect?.(integration)} disabled={connecting}
          className="w-full px-3 py-1.5 text-sm text-apricot-deep border border-apricot/50/50 rounded-md hover:bg-apricot/10 disabled:opacity-50">
          {connecting ? <AnimatedDots /> : "Reconnect"}
        </button>
      </div>
    );
  }

  if (status === "setup_required") {
    return (
      <div className="relative mt-3 flex gap-2">
        <button onClick={() => handlers.onSetup?.(integration)} disabled={connecting} className="flex-1 px-3 py-1.5 text-sm text-apricot border border-apricot/50 rounded-md hover:bg-apricot/10 disabled:opacity-50">
          Complete Setup
        </button>
        <button onClick={() => handlers.onConnect?.(integration)} disabled={connecting} className="px-3 py-1.5 text-sm text-slate rounded-md hover:bg-coal/5 disabled:opacity-50">
          {connecting ? <AnimatedDots /> : "Reconnect"}
        </button>
      </div>
    );
  }

  if (status === "select_account") {
    return (
      <div className="relative mt-3 flex gap-2">
        <button onClick={() => handlers.onSelectAccount?.(integration)} disabled={connecting} className="flex-1 px-3 py-1.5 text-sm text-plum border border-plum/50 rounded-md hover:bg-plum/10 disabled:opacity-50">
          Select Account
        </button>
        <button onClick={() => handlers.onDisconnect?.(integration)} disabled={disconnecting} className="px-3 py-1.5 text-sm text-slate rounded-md hover:bg-coal/5 disabled:opacity-50">
          {disconnecting ? <AnimatedDots /> : "Disconnect"}
        </button>
      </div>
    );
  }

  if (status === "connected") {
    // mt-auto pins Disconnect to the card's bottom edge so it lines up across a
    // row even when a sibling is taller (e.g. Meta's pixel block). pt-3 keeps a
    // 12px gap above it when the card has no slack to absorb.
    return (
      <div className="relative mt-auto pt-3">
        <button onClick={() => handlers.onDisconnect?.(integration)} disabled={disconnecting} className="w-full px-3 py-1.5 text-sm text-slate rounded-md hover:bg-apricot/10 hover:text-apricot-deep disabled:opacity-50">
          {disconnecting ? <>Disconnecting<AnimatedDots /></> : "Disconnect"}
        </button>
      </div>
    );
  }

  if (connecting) {
    return (
      <div className="relative mt-3">
        <button disabled className="relative w-full px-3 py-1.5 text-sm font-medium rounded-md bg-plum text-on-plum inline-flex items-center justify-center gap-1.5 cursor-wait">
          <ArrowPathIcon className="w-3.5 h-3.5 animate-spin" />
          Connecting
        </button>
      </div>
    );
  }

  return (
    <div className="relative mt-3">
      <AnimatedBorder />
      <button onClick={() => handlers.onConnect?.(integration)} className="relative w-full px-3 py-1.5 text-sm text-ink rounded-md hover:bg-coal/5">
        Connect
      </button>
    </div>
  );
}
