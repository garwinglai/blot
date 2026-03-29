"use client";

import Image from "next/image";

export default function IntegrationCard({ integration, isConnected, isConnecting, onConnect, disabled }) {
  return (
    <div className={`rounded-xl border-2 p-4 transition-all ${
      isConnected ? "border-plum/40 bg-plum/5" : "border-silver/40"
    }`}>
      <div className="flex flex-col items-center text-center gap-3">
        <Image
          src={integration.logo}
          alt={integration.name}
          width={40}
          height={40}
          className="opacity-60"
        />
        <div>
          <h3 className="text-sm font-medium text-ink">{integration.name}</h3>
          <p className="text-xs text-slate mt-0.5">{integration.description}</p>
        </div>

        {isConnected ? (
          <div className="flex items-center gap-1.5 text-xs text-emerald-600 font-medium">
            <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 20 20">
              <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
            </svg>
            Connected
          </div>
        ) : (
          <button
            onClick={onConnect}
            disabled={disabled || !!isConnecting}
            className="w-full px-3 py-2 bg-plum text-white rounded-lg hover:bg-plum/90 text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed transition-colors flex items-center justify-center gap-2"
          >
            {isConnecting && (
              <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />
            )}
            {isConnecting ? "Connecting..." : "Connect"}
          </button>
        )}
      </div>
    </div>
  );
}
