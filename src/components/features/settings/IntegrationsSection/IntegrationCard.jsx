"use client";

import { AnimatedBorder, SyncIcon, AnimatedDots } from "@/components/ui";
import { formatLastSynced } from "../utils";
import PixelStatusBadge from "./PixelStatusBadge";

export default function IntegrationCard({ integration, handlers, syncing, connecting, disconnecting }) {
  const { name, description, logo, status, userIntegration } = integration;
  const isConnected = status === "connected";
  const isLoading = connecting || disconnecting;

  return (
    <div className={`relative rounded-md p-4 h-full flex flex-col ${getStyles(status)} ${isLoading ? "opacity-70" : ""}`}>
      {isConnected && <AnimatedBorder />}

      <div className="relative flex items-center gap-3">
        <img src={logo} alt={`${name} logo`} className="w-10 h-10 object-contain" />
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-medium text-ink">{name}</h3>
          <StatusLabel status={status} username={userIntegration?.platform_username} connecting={connecting} />
          {isConnected && userIntegration?.last_synced_at && (
            <p className="text-xs text-slate/70">Synced {formatLastSynced(userIntegration.last_synced_at)}</p>
          )}
          {isConnected && integration.id === "meta" && userIntegration?.metadata?.pixel_status && userIntegration?.ad_account_id && (
            <PixelStatusBadge status={userIntegration.metadata.pixel_status} />
          )}
        </div>
        {isConnected && (
          <button onClick={() => handlers.onSync?.(integration)} disabled={syncing || isLoading} className="p-1.5 rounded-md hover:bg-ink/10 disabled:opacity-50">
            <SyncIcon className="w-4 h-4 text-ink" spinning={syncing} />
          </button>
        )}
      </div>

      {!isConnected && <p className="relative text-xs text-slate mt-2 flex-1">{description}</p>}

      <ActionButtons integration={integration} handlers={handlers} status={status} connecting={connecting} disconnecting={disconnecting} />
    </div>
  );
}

function getStyles(status) {
  if (status === "coming_soon") return "bg-silver/30 opacity-50";
  if (status === "connected") return "";
  if (status === "needs_reconnection") return "border border-red-400/50 bg-red-50/50";
  if (status === "setup_required") return "border border-apricot/50 bg-apricot/5";
  if (status === "select_account") return "border border-plum/50 bg-plum/5";
  return "border border-slate/30";
}

function StatusLabel({ status, username, connecting }) {
  if (connecting) return <span className="text-xs text-plum">Connecting<AnimatedDots /></span>;
  if (status === "coming_soon") return <span className="text-xs text-slate">Coming soon</span>;
  if (status === "connected" && username) return <p className="text-xs text-slate truncate">Connected as {username}</p>;
  if (status === "needs_reconnection") return <span className="text-xs text-red-600">Connection expired</span>;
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
          className="w-full px-3 py-1.5 text-sm text-red-600 border border-red-400/50 rounded-md hover:bg-red-100 disabled:opacity-50">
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
        <button onClick={() => handlers.onConnect?.(integration)} disabled={connecting} className="px-3 py-1.5 text-sm text-slate rounded-md hover:bg-ink/5 disabled:opacity-50">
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
        <button onClick={() => handlers.onDisconnect?.(integration)} disabled={disconnecting} className="px-3 py-1.5 text-sm text-slate rounded-md hover:bg-ink/5 disabled:opacity-50">
          {disconnecting ? <AnimatedDots /> : "Disconnect"}
        </button>
      </div>
    );
  }

  if (status === "connected") {
    return (
      <button onClick={() => handlers.onDisconnect?.(integration)} disabled={disconnecting} className="relative mt-3 w-full px-3 py-1.5 text-sm text-slate/70 rounded-md hover:bg-red-50 hover:text-red-600 disabled:opacity-50">
        {disconnecting ? <>Disconnecting<AnimatedDots /></> : "Disconnect"}
      </button>
    );
  }

  return (
    <div className="relative mt-3">
      <AnimatedBorder />
      <button onClick={() => handlers.onConnect?.(integration)} disabled={connecting} className="relative w-full px-3 py-1.5 text-sm text-ink rounded-md hover:bg-ink/5 disabled:opacity-50">
        {connecting ? <>Connecting<AnimatedDots /></> : "Connect"}
      </button>
    </div>
  );
}
