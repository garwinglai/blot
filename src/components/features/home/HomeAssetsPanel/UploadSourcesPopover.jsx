"use client";

import { useRef, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { ArrowUpTrayIcon } from "@heroicons/react/24/outline";
import { useWorkspace } from "@/contexts/WorkspaceContext";

const SOURCES = [
  { key: "computer", label: "Your computer", icon: "component" },
  { key: "canva", label: "Canva", icon: "/integrations/greyscale/canva_greyscale.png" },
  { key: "shopify", label: "Shopify", icon: "/integrations/greyscale/shopify_greyscale.png" },
];

export default function UploadSourcesPopover({
  onClose,
  onComputerUpload,
  onCanvaImport,
  onShopifyImport,
  canvaConnected,
  shopifyConnected,
  position,
}) {
  const ref = useRef(null);
  const { openPanel } = useWorkspace();

  const handleConnect = useCallback(() => {
    openPanel("settings", { tab: "integrations" });
    onClose();
  }, [openPanel, onClose]);

  // Close on click outside
  useEffect(() => {
    const handler = (e) => {
      if (ref.current && !ref.current.contains(e.target)) onClose();
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [onClose]);

  // Close on Escape
  useEffect(() => {
    const handler = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  const actions = {
    computer: { onClick: () => { onComputerUpload(); onClose(); }, connected: true },
    canva: { onClick: () => { onCanvaImport(); onClose(); }, connected: canvaConnected },
    shopify: { onClick: () => { onShopifyImport(); onClose(); }, connected: shopifyConnected },
  };

  const content = (
    <div ref={ref} className="min-w-[170px] bg-paper border border-slate/20 rounded-xl shadow-lg py-1">
      {SOURCES.map((src) => {
        const { onClick, connected } = actions[src.key];
        return (
          <button
            key={src.key}
            type="button"
            onClick={connected ? onClick : handleConnect}
            className="w-full flex items-center gap-2.5 px-3 py-2 text-xs text-ink hover:bg-slate/5 transition-colors"
          >
            {src.key === "computer" ? (
              <ArrowUpTrayIcon className="w-4 h-4 text-slate" />
            ) : (
              <img src={src.icon} alt={src.label} className="w-4 h-4 opacity-70" />
            )}
            <span>{src.label}</span>
            {!connected && <span className="ml-auto text-[11px] text-plum">Connect</span>}
          </button>
        );
      })}
    </div>
  );

  if (typeof position === "object" && position.top != null) {
    return createPortal(
      <div className="fixed z-[100]" style={{ top: position.top, left: position.left }}>
        {content}
      </div>,
      document.body,
    );
  }

  return (
    <div className="absolute right-0 top-full mt-1 z-50">
      {content}
    </div>
  );
}
