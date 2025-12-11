"use client";

import { AnimatedBorder, SyncIcon } from "@/components/ui";
import { formatLastSynced } from "../utils";

export default function IntegrationCard({
  name,
  description,
  logoSrc,
  status,
  onConnect,
  onSync,
  selectedFile,
  lastSynced,
  syncing,
  note,
}) {
  const isComingSoon = status === "coming_soon";
  const isConnected = status === "connected";

  return (
    <div className={`relative rounded-md p-4 ${
      isComingSoon ? "bg-silver/30 opacity-50" :
      isConnected ? "" : "border border-slate/30"
    }`}>
      {isConnected && <AnimatedBorder />}

      <div className="relative flex items-center gap-3">
        <img
          src={logoSrc}
          alt={`${name} logo`}
          className="w-10 h-10 object-contain"
        />
        <div className="flex-1 min-w-0">
          <h3 className="text-base font-medium text-ink">{name}</h3>
          {isComingSoon && (
            <span className="text-xs text-slate">Coming soon</span>
          )}
          {isConnected && selectedFile && (
            <p className="text-xs text-slate truncate">Connected to: {selectedFile}</p>
          )}
          {isConnected && lastSynced && (
            <p className="text-xs text-slate/70">Synced {formatLastSynced(lastSynced)}</p>
          )}
        </div>

        {/* Sync icon aligned with logo/name */}
        {isConnected && (
          <button
            onClick={onSync}
            disabled={syncing}
            className="p-1.5 rounded-md hover:bg-ink/10 transition-colors disabled:opacity-50"
            title={syncing ? "Syncing..." : "Re-sync"}
          >
            <SyncIcon className="w-4 h-4 text-ink" spinning={syncing} />
          </button>
        )}
      </div>

      {/* Description - always show */}
      <p className="relative text-xs text-slate mt-2">{description}</p>

      {/* Note for not-connected state */}
      {!isComingSoon && !isConnected && note && (
        <p className="relative text-xs text-slate/70 mt-2 leading-relaxed">{note}</p>
      )}

      {/* Connect button for available */}
      {!isComingSoon && !isConnected && (
        <div className="relative mt-3">
          <AnimatedBorder />
          <button
            onClick={onConnect}
            className="relative w-full px-3 py-1.5 text-sm text-ink rounded-md hover:bg-ink/5 transition-colors"
          >
            Connect
          </button>
        </div>
      )}
    </div>
  );
}
